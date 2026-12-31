import {
  createFederation,
  detachSignature,
  generateCryptoKeyPair,
  MemoryKvStore,
  type RequestContext,
  verifyJsonLd,
  verifyObject,
  verifyRequest,
} from '@fedify/fedify';
import { Activity, Application } from '@fedify/vocab';
import { RA } from '@iwasa-kosui/result';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { INSTANCE_ACTOR_IDENTIFIER } from '../../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../../domain/instant/instant.ts';
import { Relay } from '../../domain/relay/relay.ts';
import { RelayId } from '../../domain/relay/relayId.ts';
import { RelayActorUri, RelayFollowUri, RelayInboxUrl } from '../../domain/relay/relayUri.ts';
import { SubscribeRelayUseCase } from '../subscribeRelay.ts';
import { UnsubscribeRelayUseCase } from '../unsubscribeRelay.ts';

const PUBLIC_IRI = 'https://www.w3.org/ns/activitystreams#Public';
const ORIGIN = 'https://iori.example';
const RELAY_ACTOR_URI = 'https://relay.example/actor';
const RELAY_INBOX_URL = 'https://relay.example/inbox';
const FOLLOW_URI = `${ORIGIN}/#RelayFollow/5b0c6d0e-6c1f-4e0f-9b0a-3b6f2d1c9a10`;

let rsa: CryptoKeyPair;
let ed25519: CryptoKeyPair;

const setup = async () => {
  const federation = createFederation<unknown>({
    kv: new MemoryKvStore(),
    origin: ORIGIN,
    firstKnock: 'draft-cavage-http-signatures-12',
    allowPrivateAddress: true,
  });
  federation
    .setActorDispatcher('/users/{identifier}', (ctx, identifier) =>
      identifier === INSTANCE_ACTOR_IDENTIFIER
        ? new Application({ id: ctx.getActorUri(identifier), preferredUsername: identifier })
        : null)
    .setKeyPairsDispatcher(async () => [rsa, ed25519]);
  const ctx: RequestContext<unknown> = federation.createContext(new Request(`${ORIGIN}/`), undefined);
  const keyPairs = await ctx.getActorKeyPairs(INSTANCE_ACTOR_IDENTIFIER);
  const publicKeys = new Map<string, unknown>();
  for (const keyPair of keyPairs) {
    const key = keyPair.privateKey.algorithm.name === 'Ed25519'
      ? keyPair.multikey.clone({ id: keyPair.keyId })
      : keyPair.cryptographicKey;
    if (key.id) publicKeys.set(key.id.href, key);
  }
  const keyCache = {
    get: async (keyId: URL) => (publicKeys.get(keyId.href) ?? undefined) as never,
    set: async () => {},
  };
  return { ctx, keyCache };
};

const createRelay = () =>
  Relay.requestSubscription({
    relayId: RelayId.generate(),
    inboxUrl: RelayInboxUrl.orThrow(RELAY_INBOX_URL),
    actorUri: RelayActorUri.orThrow(RELAY_ACTOR_URI),
    createdAt: Instant.now(),
    followUri: RelayFollowUri.orThrow(FOLLOW_URI),
    keyUri: null,
  }, Instant.now()).aggregateState;

const sha256Base64 = async (body: string) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))).toString('base64');

describe('relay への送信', { timeout: 30_000 }, () => {
  const fetchMock = vi.fn<(request: Request) => Promise<Response>>();

  beforeAll(async () => {
    rsa = await generateCryptoKeyPair('RSASSA-PKCS1-v1_5');
    ed25519 = await generateCryptoKeyPair('Ed25519');
  }, 30_000);

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (request) => {
      if (request.url !== RELAY_INBOX_URL) {
        throw new Error(`unexpected request: ${request.url}`);
      }
      return new Response(null, { status: 202 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const sentRequest = async () => {
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0][0];
    const body = await request.clone().text();
    return { request, body, json: JSON.parse(body) as Record<string, unknown> };
  };

  const expectSignaturesCover = async (
    { request, body, json }: Awaited<ReturnType<typeof sentRequest>>,
    keyCache: Awaited<ReturnType<typeof setup>>['keyCache'],
  ) => {
    expect(json.proof).toBeDefined();
    expect(json.signature).toBeDefined();
    expect(await verifyJsonLd(json, { keyCache })).toBe(true);
    expect(await verifyObject(Activity, detachSignature(json), { keyCache })).not.toBeNull();
    expect(
      await verifyObject(Activity, {
        ...(detachSignature(json) as Record<string, unknown>),
        id: 'https://iori.example/#tampered',
      }, { keyCache }),
    )
      .toBeNull();
    expect(request.headers.get('Digest')).toBe(`SHA-256=${await sha256Base64(body)}`);
    expect(request.headers.get('Signature')).toContain('keyId=');
    expect(await verifyRequest(request.clone(), { keyCache })).not.toBeNull();
  };

  it('Follow の object と to が完全な IRI で、proof と署名が送った JSON を覆う', async () => {
    const { ctx, keyCache } = await setup();
    const useCase = SubscribeRelayUseCase.create({
      relayResolverByActorUri: { resolve: vi.fn(async () => RA.ok(createRelay())) } as never,
      relayResolverByInboxUrl: { resolve: vi.fn() } as never,
      relaySubscriptionRequestedStore: { store: vi.fn() } as never,
      relayFollowRenewedStore: { store: vi.fn(async () => RA.ok(undefined)) } as never,
    });

    await useCase.run({ relayActorUri: RELAY_ACTOR_URI, ctx });

    const sent = await sentRequest();
    expect(sent.json).toMatchObject({
      type: 'Follow',
      actor: `${ORIGIN}/users/${INSTANCE_ACTOR_IDENTIFIER}`,
      object: PUBLIC_IRI,
      to: PUBLIC_IRI,
    });
    expect(sent.json.id).toMatch(new RegExp(`^${ORIGIN}/#RelayFollow/[0-9a-f-]{36}$`));
    expect({ ...sent.json, proof: undefined, signature: undefined, id: undefined }).toEqual({
      '@context': sent.json['@context'],
      type: 'Follow',
      actor: `${ORIGIN}/users/${INSTANCE_ACTOR_IDENTIFIER}`,
      object: PUBLIC_IRI,
      to: PUBLIC_IRI,
    });
    await expectSignaturesCover(sent, keyCache);
  });

  it('解除は、購読のときと同じ id と object の Follow を Undo し、proof と署名が送った JSON を覆う', async () => {
    const { ctx, keyCache } = await setup();
    let relay: Relay | undefined;
    const subscribe = SubscribeRelayUseCase.create({
      relayResolverByActorUri: { resolve: vi.fn(async () => RA.ok(relay)) } as never,
      relaySubscriptionRequestedStore: {
        store: vi.fn(async (event: { aggregateState: Relay }) => {
          relay = event.aggregateState;
          return RA.ok(undefined);
        }),
      } as never,
      relayResolverByInboxUrl: { resolve: vi.fn(async () => RA.ok(undefined)) } as never,
      relayFollowRenewedStore: { store: vi.fn() } as never,
    });
    vi.spyOn(ctx, 'getDocumentLoader').mockReturnValue(
      (async () => ({ document: { id: RELAY_ACTOR_URI, inbox: RELAY_INBOX_URL } })) as never,
    );
    await subscribe.run({ relayActorUri: RELAY_ACTOR_URI, ctx });
    const follow = (await sentRequest()).json;
    fetchMock.mockClear();
    const unsubscribe = UnsubscribeRelayUseCase.create({
      relayResolver: { resolve: vi.fn(async () => RA.ok(relay)) } as never,
      relayUnsubscribedStore: { store: vi.fn(async () => RA.ok({ type: 'unsubscribed' })) } as never,
      relayUndoFollowSentStore: { store: vi.fn() } as never,
      relayUndoFollowFailedStore: { store: vi.fn() } as never,
    });

    await unsubscribe.run({ relayId: relay!.relayId, ctx });

    const sent = await sentRequest();
    expect(sent.request.url).toBe(RELAY_INBOX_URL);
    expect(sent.json).toMatchObject({
      type: 'Undo',
      actor: `${ORIGIN}/users/${INSTANCE_ACTOR_IDENTIFIER}`,
    });
    expect(sent.json.id).toMatch(new RegExp(`^${ORIGIN}/#RelayUndoFollow/[0-9a-f-]{36}$`));
    const undone = sent.json.object as Record<string, unknown>;
    expect({
      id: undone.id,
      type: undone.type,
      actor: undone.actor,
      object: undone.object,
      to: undone.to,
    }).toEqual({ id: follow.id, type: 'Follow', actor: follow.actor, object: PUBLIC_IRI, to: PUBLIC_IRI });
    await expectSignaturesCover(sent, keyCache);
  });

  it.each([
    ['リレーがエラーを返す', async () => new Response('gone', { status: 410 })],
    ['リレーに接続できない', async () => {
      throw new TypeError('fetch failed');
    }],
  ])('%sときも、解除は成功する', async (_name, respond) => {
    const { ctx } = await setup();
    fetchMock.mockImplementation(respond);
    const relay = createRelay();
    const store = vi.fn(async () => RA.ok({ type: 'unsubscribed' }));
    const useCase = UnsubscribeRelayUseCase.create({
      relayResolver: { resolve: vi.fn(async () => RA.ok(relay)) } as never,
      relayUnsubscribedStore: { store } as never,
      relayUndoFollowSentStore: { store: vi.fn() } as never,
      relayUndoFollowFailedStore: { store: vi.fn(async () => RA.ok(undefined)) } as never,
    });

    const result = await useCase.run({ relayId: relay.relayId, ctx });

    expect(result).toMatchObject({ ok: true, val: { type: 'unsubscribed' } });
    expect(fetchMock).toHaveBeenCalled();
    expect(store).toHaveBeenCalledOnce();
  });
});
