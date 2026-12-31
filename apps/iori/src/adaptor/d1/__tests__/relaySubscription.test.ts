import { RA } from '@iwasa-kosui/result';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Relay } from '../../../domain/relay/relay.ts';
import { RelayId } from '../../../domain/relay/relayId.ts';
import type { RelayFollowUri } from '../../../domain/relay/relayUri.ts';
import { AcceptRelaySubscriptionUseCase } from '../../../useCase/acceptRelaySubscription.ts';
import { DeleteRelayUseCase } from '../../../useCase/deleteRelay.ts';
import { SubscribeRelayUseCase } from '../../../useCase/subscribeRelay.ts';
import { UnsubscribeRelayUseCase } from '../../../useCase/unsubscribeRelay.ts';
import { createD1AcceptedRelaysResolver } from '../relay/acceptedRelaysResolver.ts';
import { createD1RelayDeletedStore } from '../relay/relayDeletedStore.ts';
import { createD1RelayResolver } from '../relay/relayResolver.ts';
import { createD1RelayResolverByActorUri } from '../relay/relayResolverByActorUri.ts';
import { createD1RelayResolverByInboxUrl } from '../relay/relayResolverByInboxUrl.ts';
import { createD1RelaySubscriptionAcceptedStore } from '../relay/relaySubscriptionAcceptedStore.ts';
import { createD1RelaySubscriptionRequestedStore } from '../relay/relaySubscriptionRequestedStore.ts';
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
  const actorDocument = { id: ACTOR_URI, inbox: 'https://relay.example/inbox' };
  const ctx = {
    getActorKeyPairs: async () => [],
    getActorUri: () => new URL('https://iori.example/users/instance.actor'),
    getDocumentLoader: async () => async () => ({ document: actorDocument }),
    sendActivity,
  } as never;
  const stale = (relay: Relay | undefined) => ({ resolve: () => RA.ok(relay) });
  const byActorUri = createD1RelayResolverByActorUri(db);
  const byId = createD1RelayResolver(db);

  const subscribe = async (relayResolverByActorUri = byActorUri) => {
    const result = await SubscribeRelayUseCase.create({
      relayResolverByActorUri,
      relayResolverByInboxUrl: createD1RelayResolverByInboxUrl(db),
      relaySubscriptionRequestedStore: createD1RelaySubscriptionRequestedStore(db),
    }).run({ relayActorUri: actorDocument.id, ctx });
    if (!result.ok) throw new Error(JSON.stringify(result.err));
    return result.val;
  };
  const accept = (followUri?: RelayFollowUri | null, relayResolverByActorUri = byActorUri) =>
    AcceptRelaySubscriptionUseCase.create({
      relayResolverByActorUri,
      relaySubscriptionAcceptedStore: createD1RelaySubscriptionAcceptedStore(db),
    }).run({ relayActorUri: ACTOR_URI, followUri: followUri ?? undefined });
  const unsubscribe = (relayId: RelayId, relayResolver = byId) =>
    UnsubscribeRelayUseCase.create({ relayResolver, relayUnsubscribedStore: createD1RelayUnsubscribedStore(db) })
      .run({ relayId, ctx });
  const deleteRelay = (relayId: RelayId, relayResolver = byId) =>
    DeleteRelayUseCase.create({ relayResolver, relayDeletedStore: createD1RelayDeletedStore(db) }).run({ relayId });

  return {
    ...fixture,
    seed: createMastodonSeed(fixture),
    actorDocument,
    sendActivity,
    stale,
    subscribe,
    accept,
    unsubscribe,
    deleteRelay,
    rows: () => sqlite.prepare('SELECT * FROM relays').all(),
    events: () =>
      sqlite.prepare('SELECT eventName FROM domain_events ORDER BY rowid').all().map(({ eventName }) => eventName),
    sent: () => sendActivity.mock.calls.map(([, , activity]) => activity as { id: URL | null; objectId: URL | null }),
  };
};

describe('リレーの解除', () => {
  it('解除すると、送った Follow の id で Undo を送り、投稿の配送先から外れる', async () => {
    const t = setup();
    const relay = await t.subscribe();
    await t.accept(relay.followUri);
    expect((await createD1AcceptedRelaysResolver(t.db).resolve()).val).toHaveLength(1);

    const result = await t.unsubscribe(relay.relayId);

    expect(result).toMatchObject({ ok: true, val: { undoFollow: 'queued' } });
    expect(t.sent().at(-1)?.objectId?.href).toBe(relay.followUri);
    expect(t.rows()).toMatchObject([{ status: 'unsubscribed', followUri: relay.followUri }]);
    expect((await createD1AcceptedRelaysResolver(t.db).resolve()).val).toEqual([]);
  });

  it('Undo を投入できなくても解除済みになり、再び解除すると Undo を何度でも送る', async () => {
    const t = setup();
    const { relayId, followUri } = await t.subscribe();
    t.sendActivity.mockClear();
    t.sendActivity.mockRejectedValueOnce(new Error('queue down'));

    expect(await t.unsubscribe(relayId)).toMatchObject({ ok: true, val: { undoFollow: 'failed' } });
    expect(t.rows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect(await t.unsubscribe(relayId)).toMatchObject({ ok: true, val: { undoFollow: 'queued' } });
    expect(await t.unsubscribe(relayId)).toMatchObject({ ok: true, val: { undoFollow: 'queued' } });

    expect(t.sent().map((undo) => undo.objectId?.href)).toEqual([followUri, followUri, followUri]);
    expect(t.events()).toEqual(['relay.subscriptionRequested', 'relay.unsubscribed']);
  });

  it('Follow の id を保存していないリレーには、iori の Follow の形の id で Undo を送る', async () => {
    const t = setup();
    const { relayId } = await t.subscribe();
    t.sqlite.exec('UPDATE relays SET followUri = NULL');

    expect((await t.unsubscribe(relayId)).ok).toBe(true);

    expect(t.sent().at(-1)?.objectId?.href).toMatch(/^https:\/\/iori\.example\/#RelayFollow\/[0-9a-f-]{36}$/);
  });

  it('読み込んだ後に再購読されたリレーは解除せず、Undo も送らない', async () => {
    const t = setup();
    const before = await t.subscribe();
    const current = await t.subscribe();
    t.sendActivity.mockClear();

    const result = await t.unsubscribe(before.relayId, t.stale(before));

    expect(result).toMatchObject({ ok: false, err: { type: 'RelayChangedError' } });
    expect(t.sendActivity).not.toHaveBeenCalled();
    expect(t.rows()).toMatchObject([{ status: 'pending', followUri: current.followUri }]);
    expect(t.events()).not.toContain('relay.unsubscribed');
  });
});

describe('リレーの再購読', () => {
  it('解除したリレーを追加すると、同じ行が新しい Follow の id で承認待ちになる', async () => {
    const t = setup();
    const first = await t.subscribe();
    await t.accept(first.followUri);
    await t.unsubscribe(first.relayId);

    const second = await t.subscribe();

    expect(second).toMatchObject({ relayId: first.relayId, status: 'pending' });
    expect(second.followUri).not.toBe(first.followUri);
    expect(t.sent().at(-1)?.id?.href).toBe(second.followUri);
    expect(t.rows()).toMatchObject([{ status: 'pending', followUri: second.followUri, acceptedAt: null }]);
  });

  it.each(['pending', 'rejected', 'accepted'])('%s のリレーも、保存した新しい id の Follow を送る', async (status) => {
    const t = setup();
    const first = await t.subscribe();
    t.sqlite.prepare('UPDATE relays SET status = ?').run(status);

    const second = await t.subscribe();

    expect(second.followUri).not.toBe(first.followUri);
    expect(t.sent().at(-1)?.id?.href).toBe(second.followUri);
    expect(t.rows()).toMatchObject([{
      status: status === 'accepted' ? 'accepted' : 'pending',
      followUri: second.followUri,
    }]);
  });

  it('actor の URI が変わっても inbox が同じリレーは、既存の行を再購読する', async () => {
    const t = setup();
    const first = await t.subscribe();
    await t.unsubscribe(first.relayId);
    t.actorDocument.id = 'https://relay.example/new-actor';

    expect(await t.subscribe()).toMatchObject({ relayId: first.relayId, status: 'pending' });

    expect(t.rows()).toMatchObject([{ actorUri: 'https://relay.example/new-actor' }]);
  });

  it('読み込んだ後に解除されたリレーは再購読せず、解除済みの状態を返す', async () => {
    const t = setup();
    const before = await t.subscribe();
    await t.unsubscribe(before.relayId);
    t.sendActivity.mockClear();
    const real = createD1RelayResolverByActorUri(t.db);
    const resolve = vi.fn(real.resolve).mockImplementationOnce(t.stale(before).resolve);

    const result = await t.subscribe({ resolve });

    expect(result).toMatchObject({ relayId: before.relayId, status: 'unsubscribed' });
    expect(t.sendActivity).not.toHaveBeenCalled();
    expect(t.rows()).toMatchObject([{ status: 'unsubscribed', followUri: before.followUri }]);
    expect(t.events()).toEqual(['relay.subscriptionRequested', 'relay.unsubscribed']);
  });

  it('同じリレーが先に追加されていたら、行もイベントも増やさず Follow も送らない', async () => {
    const t = setup();
    const added = await t.subscribe();
    t.sendActivity.mockClear();
    const real = createD1RelayResolverByActorUri(t.db);
    const missing = t.stale(undefined).resolve;
    const resolve = vi.fn(real.resolve).mockImplementationOnce(missing).mockImplementationOnce(missing);
    t.actorDocument.inbox = 'https://relay.example/other-inbox';

    expect(await t.subscribe({ resolve })).toEqual(added);

    expect(t.sendActivity).not.toHaveBeenCalled();
    expect(t.rows()).toHaveLength(1);
    expect(t.events()).toEqual(['relay.subscriptionRequested']);
  });
});

describe('リレーの Accept', () => {
  it('解除した後に届いた Accept と、再購読の前の Follow への Accept では承認しない', async () => {
    const t = setup();
    const first = await t.subscribe();
    await t.unsubscribe(first.relayId);
    expect((await t.accept(first.followUri)).ok).toBe(false);
    expect((await t.accept()).ok).toBe(false);
    const second = await t.subscribe();

    expect((await t.accept(first.followUri)).ok).toBe(false);
    expect(t.rows()).toMatchObject([{ status: 'pending' }]);
    expect((await t.accept(second.followUri)).ok).toBe(true);
    expect(t.rows()).toMatchObject([{ status: 'accepted' }]);
  });

  it('読み込んだ後に解除されたリレーは、承認済みに戻さない', async () => {
    const t = setup();
    const before = await t.subscribe();
    await t.unsubscribe(before.relayId);

    const result = await t.accept(before.followUri, t.stale(before));

    expect(result).toMatchObject({ ok: false, err: { type: 'RelayChangedError' } });
    expect(t.rows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect(t.events()).not.toContain('relay.subscriptionAccepted');
  });
});

describe('リレーの削除', () => {
  it('解除済みのリレーと連合タイムラインの項目を消し、投稿は残す', async () => {
    const t = setup();
    const relay = await t.subscribe();
    const otherRelayId = t.seed.addRelay();
    const { postId } = t.seed.addRemotePost(t.seed.addRemoteActor('alice'), 1);
    t.seed.addFederatedItem(postId, relay.relayId, 1);
    t.seed.addFederatedItem(postId, otherRelayId, 1);
    await t.unsubscribe(relay.relayId);

    expect((await t.deleteRelay(relay.relayId)).ok).toBe(true);

    expect(t.rows()).toMatchObject([{ relayId: otherRelayId }]);
    expect(t.sqlite.prepare('SELECT relayId FROM federated_timeline_items').all()).toEqual([{ relayId: otherRelayId }]);
    expect(t.sqlite.prepare('SELECT postId FROM posts').all()).toEqual([{ postId }]);
    expect(t.events().at(-1)).toBe('relay.deleted');
  });

  it('解除していないリレーと、読み込んだ後に再購読されたリレーは消さない', async () => {
    const t = setup();
    const first = await t.subscribe();
    const { postId } = t.seed.addRemotePost(t.seed.addRemoteActor('alice'), 1);
    t.seed.addFederatedItem(postId, first.relayId, 1);
    expect(await t.deleteRelay(first.relayId)).toMatchObject({ ok: false, err: { type: 'RelayStillSubscribedError' } });

    await t.unsubscribe(first.relayId);
    const unsubscribed = (await createD1RelayResolver(t.db).resolve({ relayId: first.relayId })).val;
    await t.subscribe();

    expect(await t.deleteRelay(first.relayId, t.stale(unsubscribed))).toMatchObject({
      ok: false,
      err: { type: 'RelayChangedError' },
    });
    expect(t.rows()).toMatchObject([{ status: 'pending' }]);
    expect(t.sqlite.prepare('SELECT count(*) AS n FROM federated_timeline_items').get()).toEqual({ n: 1 });
  });
});
