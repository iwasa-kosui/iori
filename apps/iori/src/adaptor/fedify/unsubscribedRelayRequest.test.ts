import type { Federation } from '@fedify/fedify';
import { RA } from '@iwasa-kosui/result';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import { federationWithObjectNotFound } from './activityPubObjectNotFound.ts';
import { signerKeyUriOf } from './inboxSigner.ts';
import { createIsUnsubscribedRelayKey } from './unsubscribedRelayRequest.ts';

const ACTOR_URI = 'https://relay.example/actor';

type Scenario = Readonly<{
  status: string;
  followed?: boolean;
  recordedKeyUri?: string;
  keyId?: string;
  type?: string;
  signatureHeader?: 'cavage' | 'rfc9421';
}>;

const post = async (
  {
    status,
    followed = false,
    recordedKeyUri,
    keyId = `${ACTOR_URI}#main-key`,
    type = 'Announce',
    signatureHeader = 'cavage',
  }: Scenario,
) => {
  const relay = { status, actorUri: ACTOR_URI } as never;
  const isUnsubscribedRelayKey = createIsUnsubscribedRelayKey({
    relayResolverByKeyUri: {
      resolve: ({ keyUri }) => RA.ok(keyUri === recordedKeyUri ? relay : undefined),
    },
    relayResolverByActorUri: {
      resolve: ({ actorUri }) => RA.ok(actorUri === ACTOR_URI ? relay : undefined),
    },
    followedByLocalActorResolverByActorUri: { resolve: () => RA.ok(followed) },
  });
  const fetch = vi.fn(async () => new Response(null, { status: 200 }));
  const app = new Hono();
  app.use(
    '*',
    federationWithObjectNotFound(
      { fetch } as unknown as Federation<void>,
      () => undefined,
      [],
      async (request) => {
        const keyUri = signerKeyUriOf(request.headers);
        return keyUri !== undefined && await isUnsubscribedRelayKey(keyUri);
      },
    ),
  );
  const headers: Record<string, string> = signatureHeader === 'cavage'
    ? { Signature: `keyId="${keyId}",algorithm="rsa-sha256",signature="x"` }
    : { 'Signature-Input': `sig1=("@method");created=1;keyid="${keyId}"`, Signature: 'sig1=:x:' };
  const response = await app.request('/inbox', { method: 'POST', headers, body: JSON.stringify({ type }) });
  return { response, delivered: fetch.mock.calls.length > 0 };
};

describe('解除したリレーからの受信', () => {
  it.each(['cavage', 'rfc9421'] as const)('%s の署名が付いた Announce は、202 を返して捨てる', async (header) => {
    const { response, delivered } = await post({ status: 'unsubscribed', signatureHeader: header });

    expect(response.status).toBe(202);
    expect(delivered).toBe(false);
  });

  it.each(['https://relay.example/actor/main-key', 'https://relay.example/keys/1'])(
    '鍵の URL が %s でも、記録した鍵の URL でリレーを見分ける',
    async (keyId) => {
      expect((await post({ status: 'unsubscribed', recordedKeyUri: keyId, keyId, type: 'Create' })).delivered).toBe(
        false,
      );
    },
  );

  it.each(['Delete', 'Update', 'Accept', 'Undo'])('解除したリレーが送った %s は処理する', async (type) => {
    expect((await post({ status: 'unsubscribed', type })).delivered).toBe(true);
  });

  it('購読中のリレーの活動は受け付ける', async () => {
    expect((await post({ status: 'accepted' })).delivered).toBe(true);
  });

  it('解除したリレーでも、個別にフォローしていれば受け付ける', async () => {
    expect((await post({ status: 'unsubscribed', followed: true })).delivered).toBe(true);
  });

  it('別の送り手が署名した活動は受け付ける', async () => {
    const keyId = 'https://remote.example/users/alice#main-key';

    expect((await post({ status: 'unsubscribed', keyId })).delivered).toBe(true);
  });
});
