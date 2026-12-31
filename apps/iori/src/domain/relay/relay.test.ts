import { describe, expect, it } from 'vitest';

import { Instant } from '../instant/instant.ts';
import { Relay } from './relay.ts';
import { RelayActorUri, RelayFollowUri } from './relayUri.ts';

const at = (ms: number) => Instant.orThrow(ms);
const followUri = RelayFollowUri.orThrow('https://iori.example/#RelayFollow/1');
const nextFollowUri = RelayFollowUri.orThrow('https://iori.example/#RelayFollow/2');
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
  it.each(['pending', 'rejected'] as const)('%s のリレーは、送った Follow への Accept で承認済みになる', (status) => {
    expect(Relay.acceptSubscription(relay(status), followUri, at(9))).toMatchObject({
      ok: true,
      val: { aggregateState: { status: 'accepted', acceptedAt: 9 } },
    });
  });

  it.each(['unsubscribed', 'accepted'] as const)('%s のリレーは、Accept を受け付けない', (status) => {
    expect(Relay.acceptSubscription(relay(status), followUri, at(9)).ok).toBe(false);
  });

  it('再購読の前に送った Follow への Accept は受け付けない', () => {
    const { aggregateState } = Relay.resubscribe(
      relay('unsubscribed'),
      { actorUri, followUri: nextFollowUri },
      at(9),
    );

    expect(Relay.acceptSubscription(aggregateState, followUri, at(10)).ok).toBe(false);
    expect(Relay.acceptSubscription(aggregateState, nextFollowUri, at(10)).ok).toBe(true);
  });

  it('Follow の id を照合できない Accept は受け付ける', () => {
    expect(Relay.acceptSubscription(relay('pending'), undefined, at(9)).ok).toBe(true);
    expect(Relay.acceptSubscription(relay('pending', { followUri: null }), followUri, at(9)).ok).toBe(true);
  });
});

describe('Relay.resubscribe', () => {
  it('承認済みのリレーは、承認済みのまま Follow の id だけを変える', () => {
    const accepted = relay('accepted');

    expect(Relay.resubscribe(accepted, { actorUri, followUri: nextFollowUri }, at(9)).aggregateState).toEqual({
      ...accepted,
      followUri: nextFollowUri,
    });
  });

  it('承認済みでも actor が変わったリレーは、承認待ちになる', () => {
    const nextActorUri = RelayActorUri.orThrow('https://relay.example/new-actor');

    expect(
      Relay.resubscribe(relay('accepted'), { actorUri: nextActorUri, followUri: nextFollowUri }, at(9)).aggregateState,
    ).toMatchObject({ status: 'pending', actorUri: nextActorUri, acceptedAt: null });
  });
});
