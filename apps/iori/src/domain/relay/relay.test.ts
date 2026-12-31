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
}, at(1)).aggregateState;
const accepted = Relay.acceptSubscription(pending, at(2)).aggregateState;
const rejected = Relay.orThrow({ ...pending, status: 'rejected' });
const unsubscribed = Relay.unsubscribe(accepted, at(3)).aggregateState;
const resubscribed = Relay.resubscribe(unsubscribed, { inboxUrl: pending.inboxUrl, followUri: nextFollowUri }, at(4))
  .aggregateState;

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

    const event = Relay.unsubscribe(relay, at(9));

    expect(event.aggregateState).toMatchObject({
      status: 'unsubscribed',
      relayId: relay.relayId,
      followUri,
      lastUnsubscribedAt: 9,
    });
    expect(event.eventName).toBe('relay.unsubscribed');
  });

  it('解除より前に公開された投稿は、転送されても取り込まない', () => {
    expect(Relay.isForwardableSince(at(2), at(3))).toBe(false);
    expect(Relay.isForwardableSince(at(4), at(3))).toBe(true);
    expect(Relay.isForwardableSince(at(2), undefined)).toBe(true);
  });
});
