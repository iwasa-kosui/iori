import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSqliteD1Fixture } from './adaptor/d1/__tests__/sqliteFixture.ts';
import { createCloudflareFederationRuntime, processCloudflareFedifyQueueBatch } from './federation.cloudflare.ts';
import type { IoriWorkerEnv } from './workerEnv.ts';

const ORIGIN = 'https://worker.example.invalid';

const setup = () => {
  const fixture = createSqliteD1Fixture();
  const insertRelay = (relayId: string, host: string, status: string) =>
    fixture.sqlite.prepare(
      'INSERT INTO relays(relayId,inboxUrl,actorUri,status,createdAt,acceptedAt,keyUri) VALUES (?,?,?,?,1,1,?)',
    ).run(relayId, `https://${host}/inbox`, `https://${host}/actor`, status, `https://${host}/keys/1`);
  insertRelay('11111111-1111-4111-8111-111111111111', 'leaving.example', 'accepted');
  insertRelay('22222222-2222-4222-8222-222222222222', 'staying.example', 'accepted');

  const store = new Map<string, string>();
  const sent: unknown[] = [];
  const env = {
    DB: fixture.binding,
    FEDIFY_KV: {
      getWithMetadata: async (key: string) => {
        const value = store.get(key);
        return { value: value === undefined ? null : JSON.parse(value), metadata: null };
      },
      put: async (key: string, value: string) => void store.set(key, value),
      delete: async (key: string) => void store.delete(key),
    } as never,
    FEDIFY_QUEUE: { send: async (body: unknown) => void sent.push(body) } as never,
    UPLOADS: {} as never,
    ORIGIN,
    VAPID_SUBJECT: 'mailto:admin@example.invalid',
  } satisfies IoriWorkerEnv;

  const forwardedCreate = {
    '@context': 'https://www.w3.org/ns/activitystreams',
    id: 'https://remote.example/activities/1',
    type: 'Create',
    actor: {
      id: 'https://remote.example/users/alice',
      type: 'Person',
      preferredUsername: 'alice',
      inbox: 'https://remote.example/users/alice/inbox',
    },
    to: 'https://www.w3.org/ns/activitystreams#Public',
    object: {
      id: 'https://remote.example/notes/1',
      type: 'Note',
      content: 'hi',
      published: '2000-01-01T00:00:00Z',
      to: 'https://www.w3.org/ns/activitystreams#Public',
      attributedTo: {
        id: 'https://remote.example/users/alice',
        type: 'Person',
        preferredUsername: 'alice',
        inbox: 'https://remote.example/users/alice/inbox',
      },
    },
  };

  const receiveThenUnsubscribeThenProcess = async (signerHost: string) => {
    const runtime = await createCloudflareFederationRuntime(env, vi.fn());
    await runtime.isFromUnsubscribedRelay(
      new Request(`${ORIGIN}/inbox`, {
        method: 'POST',
        headers: { Signature: `keyId="https://${signerHost}/keys/1",signature="x"` },
      }),
    );
    await runtime.queue.enqueue(
      {
        type: 'inbox',
        id: crypto.randomUUID(),
        baseUrl: ORIGIN,
        activity: forwardedCreate,
        started: new Date().toISOString(),
        attempt: 0,
        identifier: null,
        traceContext: {},
      } as never,
    );
    fixture.sqlite.prepare(
      'UPDATE relays SET status = \'unsubscribed\', lastUnsubscribedAt = ? WHERE actorUri = ?',
    ).run(Date.now(), 'https://leaving.example/actor');
    const ack = vi.fn();
    await processCloudflareFedifyQueueBatch(
      { messages: [{ body: sent[0], ack, retry: vi.fn() }] } as never,
      env,
      vi.fn(),
    );
    expect(ack).toHaveBeenCalledOnce();
    return fixture.sqlite.prepare('SELECT relayId FROM federated_timeline_items').all();
  };

  return { receiveThenUnsubscribeThenProcess };
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('no network in this test');
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('解除の前から Queue にあった転送の Create', { timeout: 30_000 }, () => {
  it('解除したリレーが署名したものは取り込まない', async () => {
    const items = await setup().receiveThenUnsubscribeThenProcess('leaving.example');

    expect(items).toEqual([]);
  });

  it('購読を続けているリレーが署名したものは、解除より前に公開されていても取り込む', async () => {
    const items = await setup().receiveThenUnsubscribeThenProcess('staying.example');

    expect(items).toEqual([{ relayId: '22222222-2222-4222-8222-222222222222' }]);
  });
});
