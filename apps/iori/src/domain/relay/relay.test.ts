import { describe, expect, it } from 'vitest';

import { Instant } from '../instant/instant.ts';
import { Relay } from './relay.ts';
import { RelayId } from './relayId.ts';
import { RelayActorUri, RelayFollowUri, RelayInboxUrl } from './relayUri.ts';

const at = (ms: number) => Instant.orThrow(ms);
const followUri = RelayFollowUri.orThrow('https://iori.example/#RelayFollow/1');
const nextFollowUri = RelayFollowUri.orThrow('https://iori.example/#RelayFollow/2');

const pending = Relay.requestSubscription({
  relayId: RelayId.generate(),
  inboxUrl: RelayInboxUrl.orThrow('https://relay.example/inbox'),
  actorUri: RelayActorUri.orThrow('https://relay.example/actor'),
  createdAt: at(1),
  followUri,
  keyUri: null,
}, at(1)).aggregateState;
const accepted = Relay.acceptSubscription(pending, at(2)).aggregateState;
const rejected = Relay.orThrow({ ...pending, status: 'rejected' });
const unsubscribed = Relay.unsubscribe(accepted, { keyUri: null }, at(3)).aggregateState;
const resubscribed = Relay.resubscribe(
  unsubscribed,
  { actorUri: pending.actorUri, inboxUrl: pending.inboxUrl, followUri: nextFollowUri, keyUri: null },
  at(4),
).aggregateState;

describe('Relay', () => {
  it('解除したリレーは、遅れて届いた Accept を受け付けない', () => {
    expect(Relay.awaitingAcceptance(unsubscribed, followUri)).toMatchObject({
      ok: false,
      err: { type: 'RelayNotAwaitingAcceptanceError' },
    });
    expect(Relay.awaitingAcceptance(unsubscribed, undefined).ok).toBe(false);
  });

  it('再び追加したリレーは、解除の前の Follow への Accept を受け付けず、新しい Follow への Accept を受け付ける', () => {
    expect(Relay.awaitingAcceptance(resubscribed, followUri).ok).toBe(false);
    expect(Relay.awaitingAcceptance(resubscribed, nextFollowUri).ok).toBe(true);
  });

  it.each([pending, accepted, rejected])('$status のリレーを解除できる', (relay) => {
    if (!Relay.isSubscribed(relay)) throw new Error('not subscribed');

    const event = Relay.unsubscribe(relay, { keyUri: null }, at(9));

    expect(event.aggregateState).toMatchObject({
      status: 'unsubscribed',
      relayId: relay.relayId,
      followUri,
      lastUnsubscribedAt: 9,
    });
    expect(event.eventName).toBe('relay.unsubscribed');
  });

  it('解除していないリレーは、送り直す前の Follow への Accept でも承認済みになる', () => {
    const renewed = Relay.renewFollow(pending, nextFollowUri, at(5)).aggregateState;

    expect(Relay.awaitingAcceptance(renewed, followUri).ok).toBe(true);
  });
});
