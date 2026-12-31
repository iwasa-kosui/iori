import type { Federation } from '@fedify/fedify';
import { RA } from '@iwasa-kosui/result';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import { federationWithObjectNotFound } from './activityPubObjectNotFound.ts';
import { createIsFromUnsubscribedRelay } from './unsubscribedRelayRequest.ts';

const ACTOR_URI = 'https://relay.example/actor';

const post = async (
  { status, followed = false, headers }: { status: string; followed?: boolean; headers: Record<string, string> },
) => {
  const fetch = vi.fn(async () => new Response(null, { status: 200 }));
  const app = new Hono();
  app.use(
    '*',
    federationWithObjectNotFound(
      { fetch } as unknown as Federation<void>,
      () => undefined,
      [],
      createIsFromUnsubscribedRelay({
        relayResolverByActorUri: {
          resolve: ({ actorUri }) => RA.ok(actorUri === ACTOR_URI ? { status } as never : undefined),
        },
        followedByLocalActorResolverByActorUri: { resolve: () => RA.ok(followed) },
      }),
    ),
  );
  const response = await app.request('/inbox', { method: 'POST', headers, body: '{"type":"Announce"}' });
  return { response, delivered: fetch.mock.calls.length > 0 };
};

const cavage = { Signature: `keyId="${ACTOR_URI}#main-key",algorithm="rsa-sha256",signature="x"` };
const rfc9421 = {
  'Signature-Input': `sig1=("@method");created=1;keyid="${ACTOR_URI}#main-key"`,
  Signature: 'sig1=:x:',
};

describe('解除したリレーからの受信', () => {
  it.each([cavage, rfc9421])('解除したリレーの署名が付いた活動は、202 を返して捨てる', async (headers) => {
    const { response, delivered } = await post({ status: 'unsubscribed', headers });

    expect(response.status).toBe(202);
    expect(delivered).toBe(false);
  });

  it('購読中のリレーの活動は受け付ける', async () => {
    expect((await post({ status: 'accepted', headers: cavage })).delivered).toBe(true);
  });

  it('解除したリレーでも、個別にフォローしていれば受け付ける', async () => {
    expect((await post({ status: 'unsubscribed', followed: true, headers: cavage })).delivered).toBe(true);
  });

  it('別の送り手が署名した活動は受け付ける', async () => {
    const headers = { Signature: 'keyId="https://remote.example/users/alice#main-key",signature="x"' };

    expect((await post({ status: 'unsubscribed', headers })).delivered).toBe(true);
  });
});
