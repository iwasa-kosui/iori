import { describe, expect, it } from 'vitest';

import { Instant } from '../instant/instant.ts';
import { Relay } from './relay.ts';
import { RelayActorUri, RelayFollowUri, RelayInboxUrl } from './relayUri.ts';

const at = (ms: number) => Instant.orThrow(ms);
const followUri = RelayFollowUri.orThrow('https://iori.example/#RelayFollow/1');
const nextFollowUri = RelayFollowUri.orThrow('https://iori.example/#RelayFollow/2');
const inboxUrl = RelayInboxUrl.orThrow('https://relay.example/new-inbox');
const actorUri = RelayActorUri.orThrow('https://relay.example/actor');

const relay = (status: Relay['status'], overrides: Partial<Relay> = {}) =>
  Relay.parseOrThrow({
    relayId: '11111111-1111-4111-8111-111111111111',
    inboxUrl: 'https://relay.example/inbox',
    actorUri,
    status,
    createdAt: 1,
    acceptedAt: status === 'accepted' ? 2 : null,
    followUri,
    ...overrides,
  });

describe('Relay.acceptSubscription', () => {
  it.each(['pending', 'rejected'] as const)('%s のリレーは、Accept で承認済みになる', (status) => {
    expect(Relay.acceptSubscription(relay(status), at(9))).toMatchObject({
      ok: true,
      val: { aggregateState: { status: 'accepted', acceptedAt: 9 } },
    });
  });

  it.each(['unsubscribed', 'accepted'] as const)('%s のリレーは、Accept を受け付けない', (status) => {
    expect(Relay.acceptSubscription(relay(status), at(9)).ok).toBe(false);
  });
});

describe('Relay.resubscribe', () => {
  it('承認済みのリレーは、承認済みのまま inbox だけを変える', () => {
    const accepted = relay('accepted');

    expect(Relay.resubscribe(accepted, { actorUri, inboxUrl, followUri: nextFollowUri }, at(9)).aggregateState).toEqual(
      {
        ...accepted,
        inboxUrl,
      },
    );
  });

  it('Follow の id を保存していない承認済みのリレーには、新しい id を保存する', () => {
    const accepted = relay('accepted', { followUri: null });

    expect(Relay.resubscribe(accepted, { actorUri, inboxUrl, followUri: nextFollowUri }, at(9)).aggregateState)
      .toMatchObject({ status: 'accepted', followUri: nextFollowUri });
  });

  it('承認済みでも actor が変わったリレーは、承認待ちになる', () => {
    const nextActorUri = RelayActorUri.orThrow('https://relay.example/new-actor');

    expect(
      Relay.resubscribe(relay('accepted'), { actorUri: nextActorUri, inboxUrl, followUri: nextFollowUri }, at(9))
        .aggregateState,
    ).toMatchObject({ status: 'pending', actorUri: nextActorUri, acceptedAt: null });
  });
});
