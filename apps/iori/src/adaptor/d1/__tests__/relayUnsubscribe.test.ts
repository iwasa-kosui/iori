import { RA } from '@iwasa-kosui/result';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FederatedTimelineItem } from '../../../domain/federatedTimeline/federatedTimelineItem.ts';
import { FederatedTimelineItemId } from '../../../domain/federatedTimeline/federatedTimelineItemId.ts';
import { Instant } from '../../../domain/instant/instant.ts';
import { PostId } from '../../../domain/post/postId.ts';
import { RelayId } from '../../../domain/relay/relayId.ts';
import { RelayActorUri } from '../../../domain/relay/relayUri.ts';
import { AcceptRelaySubscriptionUseCase } from '../../../useCase/acceptRelaySubscription.ts';
import { SubscribeRelayUseCase } from '../../../useCase/subscribeRelay.ts';
import { UnsubscribeRelayUseCase } from '../../../useCase/unsubscribeRelay.ts';
import { createD1FederatedTimelineItemCreatedStore } from '../federatedTimeline/federatedTimelineItemCreatedStore.ts';
import { createD1AllRelaysResolver } from '../relay/allRelaysResolver.ts';
import { createD1RelayFollowRenewedStore } from '../relay/relayFollowRenewedStore.ts';
import { createD1RelayResolver } from '../relay/relayResolver.ts';
import { createD1RelayResolverByActorUri } from '../relay/relayResolverByActorUri.ts';
import { createD1RelayResolverByInboxUrl } from '../relay/relayResolverByInboxUrl.ts';
import { createD1RelaySubscriptionAcceptedStore } from '../relay/relaySubscriptionAcceptedStore.ts';
import { createD1RelaySubscriptionRequestedStore } from '../relay/relaySubscriptionRequestedStore.ts';
import { createD1RelayUndoFollowFailedStore } from '../relay/relayUndoFollowFailedStore.ts';
import { createD1RelayUndoFollowSentStore } from '../relay/relayUndoFollowSentStore.ts';
import { createD1RelayUnsubscribedStore } from '../relay/relayUnsubscribedStore.ts';
import { createMastodonSeed } from './mastodonSeed.ts';
import { createSqliteD1Fixture } from './sqliteFixture.ts';

const ACTOR_URI = 'https://relay.example/actor';

const fixtures: ReturnType<typeof createSqliteD1Fixture>[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.sqlite.close();
});

const setup = () => {
  const fixture = createSqliteD1Fixture();
  fixtures.push(fixture);
  const { db, sqlite } = fixture;
  const sendActivity = vi.fn(async (..._args: unknown[]) => {});
  const actorDocument: { id: string; inbox: string; publicKey?: { id: string } } = {
    id: ACTOR_URI,
    inbox: 'https://relay.example/inbox',
  };
  const ctx = {
    getActorKeyPairs: async () => [],
    getActorUri: () => new URL('https://iori.example/users/instance.actor'),
    getDocumentLoader: async () => async () => ({ document: actorDocument }),
    sendActivity,
  } as never;
  const subscribe = () =>
    SubscribeRelayUseCase.create({
      relayResolverByActorUri: createD1RelayResolverByActorUri(db),
      relaySubscriptionRequestedStore: createD1RelaySubscriptionRequestedStore(db),
      relayResolverByInboxUrl: createD1RelayResolverByInboxUrl(db),
      relayFollowRenewedStore: createD1RelayFollowRenewedStore(db),
    }).run({ relayActorUri: actorDocument.id, ctx });
  const accept = () =>
    AcceptRelaySubscriptionUseCase.create({
      relayResolverByActorUri: createD1RelayResolverByActorUri(db),
      relaySubscriptionAcceptedStore: createD1RelaySubscriptionAcceptedStore(db),
    }).run({ relayActorUri: RelayActorUri.orThrow(ACTOR_URI) });
  const unsubscribe = (relayId: RelayId, relayResolver = createD1RelayResolver(db)) =>
    UnsubscribeRelayUseCase.create({
      relayResolver,
      relayUnsubscribedStore: createD1RelayUnsubscribedStore(db),
      relayUndoFollowSentStore: createD1RelayUndoFollowSentStore(db),
      relayUndoFollowFailedStore: createD1RelayUndoFollowFailedStore(db),
    }).run({ relayId, ctx });
  const relayRows = () => sqlite.prepare('SELECT * FROM relays').all() as Record<string, unknown>[];
  const eventCount = (name: string) =>
    Number(
      (sqlite.prepare('SELECT count(*) AS n FROM domain_events WHERE eventName = ?').get(name) as { n: number }).n,
    );
  const sentActivities = () => sendActivity.mock.calls.map((call) => call[2] as { id: URL; objectId: URL | null });
  return {
    ...fixture,
    seed: createMastodonSeed(fixture),
    subscribe,
    accept,
    unsubscribe,
    relayRows,
    eventCount,
    sendActivity,
    sentActivities,
    actorDocument,
  };
};

const subscribed = async (t: ReturnType<typeof setup>) => {
  const result = await t.subscribe();
  if (!result.ok) throw new Error(JSON.stringify(result.err));
  return result.val;
};

describe('リレーの解除', () => {
  it.each(['pending', 'accepted', 'rejected'])('%s のリレーを解除すると、一覧から消える', async (status) => {
    const t = setup();
    const relay = await subscribed(t);
    t.sqlite.prepare('UPDATE relays SET status = ?').run(status);

    const result = await t.unsubscribe(relay.relayId);

    expect(result).toMatchObject({ ok: true, val: { type: 'unsubscribed' } });
    expect(t.relayRows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect((await createD1AllRelaysResolver(t.db).resolve()).val).toEqual([]);
    expect(t.relayRows()[0]?.lastUnsubscribedAt).toBeGreaterThan(0);
  });

  it('受信済みの投稿は残り、解除の後はそのリレーの投稿を追加しない', async () => {
    const t = setup();
    const relay = await subscribed(t);
    const alice = t.seed.addRemoteActor('alice');
    const { postId: received } = t.seed.addRemotePost(alice, 1);
    const { postId: late } = t.seed.addRemotePost(alice, 2);
    t.seed.addFederatedItem(received, relay.relayId, 1);

    await t.unsubscribe(relay.relayId);
    await createD1FederatedTimelineItemCreatedStore(t.db).store(
      FederatedTimelineItem.createFederatedTimelineItem({
        federatedTimelineItemId: FederatedTimelineItemId.generate(),
        postId: PostId.orThrow(late),
        relayId: relay.relayId,
        receivedAt: Instant.now(),
      }, Instant.now()),
    );

    expect(t.sqlite.prepare('SELECT postId FROM federated_timeline_items').all()).toEqual([{ postId: received }]);
    expect(t.eventCount('federatedTimelineItem.created')).toBe(0);
  });

  it('2回の解除がどちらも購読中の状態を読んでも、Undo は1回だけ送る', async () => {
    const t = setup();
    const relay = await subscribed(t);
    t.sendActivity.mockClear();
    const stale = { resolve: () => RA.ok(relay) };

    const results = [await t.unsubscribe(relay.relayId, stale), await t.unsubscribe(relay.relayId, stale)];

    expect(results.map((result) => result.ok && result.val.type)).toEqual(['unsubscribed', 'alreadyUnsubscribed']);
    expect(t.sendActivity).toHaveBeenCalledTimes(1);
    expect(t.eventCount('relay.unsubscribed')).toBe(1);
  });

  it('解除の後に届いた Accept で、購読中に戻らない', async () => {
    const t = setup();
    const relay = await subscribed(t);
    await t.unsubscribe(relay.relayId);

    const result = await t.accept();

    expect(result.ok).toBe(false);
    expect(t.relayRows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect(t.eventCount('relay.subscriptionAccepted')).toBe(0);
  });

  it('読み込んだ後に解除されたリレーを、承認の保存で購読中に戻さない', async () => {
    const t = setup();
    const relay = await subscribed(t);
    const before = (await createD1RelayResolverByActorUri(t.db).resolve({
      actorUri: RelayActorUri.orThrow(ACTOR_URI),
    })).val;
    await t.unsubscribe(relay.relayId);

    await AcceptRelaySubscriptionUseCase.create({
      relayResolverByActorUri: { resolve: () => RA.ok(before) },
      relaySubscriptionAcceptedStore: createD1RelaySubscriptionAcceptedStore(t.db),
    }).run({ relayActorUri: RelayActorUri.orThrow(ACTOR_URI) });

    expect(t.relayRows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect(t.eventCount('relay.subscriptionAccepted')).toBe(0);
  });

  it('解除の後に同じリレーを追加すると、同じ記録が承認待ちになり、Follow の id は新しくなる', async () => {
    const t = setup();
    const first = await subscribed(t);
    await t.unsubscribe(first.relayId);

    const second = await subscribed(t);

    expect(second).toMatchObject({ relayId: first.relayId, status: 'pending' });
    expect(second.followUri).not.toBe(first.followUri);
    expect(t.relayRows()).toMatchObject([{ status: 'pending', followUri: second.followUri, acceptedAt: null }]);
    expect(t.sentActivities().at(-1)?.id.href).toBe(second.followUri);
    expect((await t.accept()).ok).toBe(true);
    expect(t.relayRows()).toMatchObject([{ status: 'accepted' }]);
  });

  it('id を記録する前に購読したリレーも解除できる', async () => {
    const t = setup();
    const relay = await subscribed(t);
    t.sqlite.prepare('UPDATE relays SET followUri = NULL').run();
    t.sendActivity.mockClear();

    const result = await t.unsubscribe(relay.relayId);

    expect(result).toMatchObject({ ok: true, val: { type: 'unsubscribed' } });
    expect(t.sentActivities()[0]?.objectId?.href).toMatch(/#RelayFollow\//);
  });

  it('存在しないリレーは解除できない', async () => {
    const t = setup();

    const result = await t.unsubscribe(RelayId.generate());

    expect(result).toMatchObject({ ok: false, err: { type: 'RelayNotFoundError' } });
    expect(t.sendActivity).not.toHaveBeenCalled();
  });

  it('actor の URI が変わっても inbox が同じリレーは、解除の後に追加できる', async () => {
    const t = setup();
    const first = await subscribed(t);
    await t.unsubscribe(first.relayId);
    t.actorDocument.id = 'https://relay.example/relay-actor';

    const second = await subscribed(t);

    expect(second).toMatchObject({ relayId: first.relayId, status: 'pending' });
    expect(t.relayRows()).toMatchObject([{ actorUri: 'https://relay.example/relay-actor', status: 'pending' }]);
  });

  it('承認待ちのリレーを追加し直すと、新しい id の Follow を送って保存し、解除もその id を使う', async () => {
    const t = setup();
    const first = await subscribed(t);

    const second = await subscribed(t);

    expect(second.followUri).not.toBe(first.followUri);
    expect(t.sentActivities().map((activity) => activity.id.href)).toEqual([first.followUri, second.followUri]);
    expect(t.relayRows()).toMatchObject([{ status: 'pending', followUri: second.followUri }]);
    await t.unsubscribe(first.relayId);
    expect(t.sentActivities().at(-1)?.objectId?.href).toBe(second.followUri);
  });

  it('承認済みのリレーを追加し直しても、Follow の id は変えない', async () => {
    const t = setup();
    const first = await subscribed(t);
    await t.accept();

    await subscribed(t);

    expect(t.sentActivities().at(-1)?.id.href).toBe(first.followUri);
    expect(t.relayRows()).toMatchObject([{ status: 'accepted', followUri: first.followUri }]);
  });

  it('Undo の送信に失敗したリレーは、もう一度解除すると送り直し、送れた後は送らない', async () => {
    const t = setup();
    const relay = await subscribed(t);
    t.sendActivity.mockClear();
    t.sendActivity.mockRejectedValueOnce(new Error('queue down'));

    expect(await t.unsubscribe(relay.relayId)).toMatchObject({ ok: true, val: { type: 'unsubscribed' } });
    expect(t.relayRows()).toMatchObject([{ status: 'unsubscribed', undoSentAt: null }]);
    expect(await t.unsubscribe(relay.relayId)).toMatchObject({ ok: true, val: { type: 'alreadyUnsubscribed' } });
    await t.unsubscribe(relay.relayId);

    expect(t.sendActivity).toHaveBeenCalledTimes(2);
    expect(t.relayRows()[0]?.undoSentAt).toBeGreaterThan(0);
  });

  it('2回の送り直しがどちらも未送信の状態を読んでも、Undo は1回だけ送る', async () => {
    const t = setup();
    const relay = await subscribed(t);
    t.sendActivity.mockRejectedValueOnce(new Error('queue down'));
    await t.unsubscribe(relay.relayId);
    const unsent = (await createD1RelayResolver(t.db).resolve({ relayId: relay.relayId })).val;
    const stale = { resolve: () => RA.ok(unsent) };
    t.sendActivity.mockClear();

    await t.unsubscribe(relay.relayId, stale);
    await t.unsubscribe(relay.relayId, stale);

    expect(t.sendActivity).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['購読するとき', true],
    ['鍵の URL を記録していないリレーを解除するとき', false],
  ])('%sに、actor の公開鍵の id を記録する', async (_name, atSubscribe) => {
    const t = setup();
    const keyId = 'https://relay.example/actor/main-key';
    if (atSubscribe) t.actorDocument.publicKey = { id: keyId };
    const relay = await subscribed(t);
    t.actorDocument.publicKey = { id: keyId };

    await t.unsubscribe(relay.relayId);

    expect(t.relayRows()).toMatchObject([{ keyUri: keyId }]);
  });
});
