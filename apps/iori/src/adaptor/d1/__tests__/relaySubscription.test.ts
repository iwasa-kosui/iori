import { Accept, Follow } from '@fedify/vocab';
import { RA } from '@iwasa-kosui/result';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Relay } from '../../../domain/relay/relay.ts';
import { RelayId } from '../../../domain/relay/relayId.ts';
import { AcceptRelaySubscriptionUseCase } from '../../../useCase/acceptRelaySubscription.ts';
import { SubscribeRelayUseCase } from '../../../useCase/subscribeRelay.ts';
import { UnsubscribeRelayUseCase } from '../../../useCase/unsubscribeRelay.ts';
import { createOnAccept } from '../../fedify/inboxListener/onAccept.ts';
import { createD1AcceptedRelaysResolver } from '../relay/acceptedRelaysResolver.ts';
import { createD1AllRelaysResolver } from '../relay/allRelaysResolver.ts';
import { createD1RelayResolver } from '../relay/relayResolver.ts';
import { createD1RelayResolverByActorUri } from '../relay/relayResolverByActorUri.ts';
import { createD1RelayResolverByInboxUrl } from '../relay/relayResolverByInboxUrl.ts';
import { createD1RelaySubscriptionAcceptedStore } from '../relay/relaySubscriptionAcceptedStore.ts';
import { createD1RelaySubscriptionRequestedStore } from '../relay/relaySubscriptionRequestedStore.ts';
import { createD1RelayUnsubscribedStore } from '../relay/relayUnsubscribedStore.ts';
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
    getDocumentLoader: async () => async () => {
      if (actorDocument.inbox === '') throw new Error('not found');
      return { document: actorDocument };
    },
    sendActivity,
  } as never;
  const stale = (relay: Relay | undefined) => ({ resolve: () => RA.ok(relay) });
  const byActorUri = createD1RelayResolverByActorUri(db);
  const byId = createD1RelayResolver(db);

  const byInboxUrl = createD1RelayResolverByInboxUrl(db);

  const request = (
    { relayActorUri = ACTOR_URI, relayResolverByActorUri = byActorUri, relayResolverByInboxUrl = byInboxUrl } = {},
  ) =>
    SubscribeRelayUseCase.create({
      relayResolverByActorUri,
      relayResolverByInboxUrl,
      relaySubscriptionRequestedStore: createD1RelaySubscriptionRequestedStore(db),
    }).run({ relayActorUri, ctx });
  const subscribe = async () => {
    const result = await request();
    if (!result.ok) throw new Error(JSON.stringify(result.err));
    return result.val.relay;
  };
  const receiveAccept = (followUri: string | null, relayResolverByActorUri = byActorUri) =>
    createOnAccept({
      origin: 'https://iori.example',
      relayResolverByActorUri,
      acceptRelaySubscriptionUseCase: AcceptRelaySubscriptionUseCase.create({
        relayResolverByActorUri,
        relaySubscriptionAcceptedStore: createD1RelaySubscriptionAcceptedStore(db),
      }),
    } as never)(
      ctx,
      new Accept({
        actor: new URL(ACTOR_URI),
        object: new Follow({
          id: new URL(followUri!),
          actor: new URL('https://iori.example/users/instance.actor'),
          object: new URL('https://www.w3.org/ns/activitystreams#Public'),
        }),
      }),
    );
  const unsubscribe = (relayId: RelayId, relayResolver = byId) =>
    UnsubscribeRelayUseCase.create({ relayResolver, relayUnsubscribedStore: createD1RelayUnsubscribedStore(db) })
      .run({ relayId, ctx });

  return {
    ...fixture,
    actorDocument,
    sendActivity,
    stale,
    byActorUri,
    request,
    subscribe,
    receiveAccept,
    unsubscribe,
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
    await t.receiveAccept(relay.followUri);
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
    await t.receiveAccept(first.followUri);
    await t.unsubscribe(first.relayId);

    const second = await t.subscribe();

    expect(second).toMatchObject({ relayId: first.relayId, status: 'pending' });
    expect(second.followUri).not.toBe(first.followUri);
    expect(t.sent().at(-1)?.id?.href).toBe(second.followUri);
    expect(t.rows()).toMatchObject([{ status: 'pending', followUri: second.followUri, acceptedAt: null }]);
  });

  it.each(['pending', 'rejected'])('%s のリレーも、保存した新しい id の Follow を送る', async (status) => {
    const t = setup();
    const first = await t.subscribe();
    t.sqlite.prepare('UPDATE relays SET status = ?').run(status);

    const second = await t.subscribe();

    expect(second.followUri).not.toBe(first.followUri);
    expect(t.sent().at(-1)?.id?.href).toBe(second.followUri);
    expect(t.rows()).toMatchObject([{ status: 'pending', followUri: second.followUri }]);
  });

  it('承認済みのリレーは、承認済みのまま、保存した新しい id の Follow を送る', async () => {
    const t = setup();
    const first = await t.subscribe();
    await t.receiveAccept(first.followUri);

    const second = await t.subscribe();

    expect(second.followUri).not.toBe(first.followUri);
    expect(t.sent().at(-1)?.id?.href).toBe(second.followUri);
    expect(t.rows()).toMatchObject([{ status: 'accepted', followUri: second.followUri }]);
  });

  it('Follow を投入できないと、承認待ちにして失敗を返し、追加し直すと送り直す', async () => {
    const t = setup();
    t.sendActivity.mockRejectedValueOnce(new Error('queue down'));

    expect(await t.request()).toMatchObject({ ok: true, val: { relay: { status: 'pending' }, follow: 'failed' } });
    expect(await t.request()).toMatchObject({ ok: true, val: { relay: { status: 'pending' }, follow: 'queued' } });

    expect(t.rows()).toMatchObject([{ status: 'pending', followUri: t.sent().at(-1)?.id?.href }]);
  });

  it.each(['pending', 'accepted', 'unsubscribed'])(
    '%s のリレーの inbox が変わったら、保存して新しい inbox に送る',
    async (status) => {
      const t = setup();
      await t.subscribe();
      t.sqlite.prepare('UPDATE relays SET status = ?').run(status);
      t.actorDocument.inbox = 'https://relay.example/new-inbox';

      await t.subscribe();

      expect(t.rows()).toMatchObject([{ inboxUrl: 'https://relay.example/new-inbox' }]);
      expect(t.sendActivity.mock.calls.at(-1)?.[1]).toMatchObject({
        inboxId: new URL('https://relay.example/new-inbox'),
      });
    },
  );

  it('actor を取得できないと、状態を変えずにエラーを返す', async () => {
    const t = setup();
    const { relayId } = await t.subscribe();
    await t.unsubscribe(relayId);
    const before = t.rows();
    t.sendActivity.mockClear();
    t.actorDocument.inbox = '';

    expect(await t.request()).toMatchObject({ ok: false, err: { type: 'RelayActorLookupError' } });

    expect(t.rows()).toEqual(before);
    expect(t.sendActivity).not.toHaveBeenCalled();
  });

  it('入力した URL と別の origin の id を持つ actor は受け付けず、その id のリレーを変えない', async () => {
    const t = setup();
    await t.subscribe();
    const before = t.rows();
    t.sendActivity.mockClear();
    t.actorDocument.inbox = 'https://attacker.example/inbox';

    expect(await t.request({ relayActorUri: 'https://attacker.example/actor' })).toMatchObject({
      ok: false,
      err: { type: 'RelayActorLookupError' },
    });

    expect(t.rows()).toEqual(before);
    expect(t.sendActivity).not.toHaveBeenCalled();
  });

  it.each(['pending', 'accepted', 'rejected'])(
    'inbox だけが %s のリレーと一致する actor は登録済みのエラーにし、既存の行を変えない',
    async (status) => {
      const t = setup();
      await t.subscribe();
      t.sqlite.prepare('UPDATE relays SET status = ?').run(status);
      const before = t.rows();
      t.sendActivity.mockClear();
      t.actorDocument.id = 'https://relay.example/new-actor';

      expect(await t.request({ relayActorUri: t.actorDocument.id })).toMatchObject({
        ok: false,
        err: { type: 'RelayAlreadyExistsError' },
      });

      expect(t.rows()).toEqual(before);
      expect(t.sendActivity).not.toHaveBeenCalled();
    },
  );

  it('新しい inbox を別のリレーが使っていると、どちらの行も変えずにエラーを返す', async () => {
    const t = setup();
    await t.subscribe();
    t.sqlite.exec(`INSERT INTO relays(relayId,inboxUrl,actorUri,status,createdAt)
      VALUES ('${RelayId.generate()}','https://relay.example/new-inbox','https://other.example/actor','accepted',1)`);
    const before = t.rows();
    t.sendActivity.mockClear();
    t.actorDocument.inbox = 'https://relay.example/new-inbox';

    expect(await t.request()).toMatchObject({ ok: false, err: { type: 'RelayAlreadyExistsError' } });
    expect(await t.request({ relayResolverByInboxUrl: t.stale(undefined) })).toMatchObject({
      ok: true,
      val: { follow: 'skipped' },
    });

    expect(t.rows()).toEqual(before);
    expect(t.sendActivity).not.toHaveBeenCalled();
  });

  it('actor の URI が変わっても inbox が同じ解除済みのリレーは、既存の行を再購読する', async () => {
    const t = setup();
    const first = await t.subscribe();
    await t.unsubscribe(first.relayId);
    t.actorDocument.id = 'https://relay.example/new-actor';

    expect(await t.request({ relayActorUri: t.actorDocument.id })).toMatchObject({
      ok: true,
      val: { relay: { relayId: first.relayId, status: 'pending' }, follow: 'queued' },
    });

    expect(t.rows()).toMatchObject([{ actorUri: 'https://relay.example/new-actor' }]);
  });

  it('読み込んだ後に解除されたリレーは再購読せず、解除済みの状態を返す', async () => {
    const t = setup();
    const before = await t.subscribe();
    await t.unsubscribe(before.relayId);
    t.sendActivity.mockClear();
    const resolve = vi.fn(t.byActorUri.resolve).mockImplementationOnce(t.stale(before).resolve);

    const result = await t.request({ relayResolverByActorUri: { resolve } });

    expect(result).toMatchObject({
      ok: true,
      val: { relay: { relayId: before.relayId, status: 'unsubscribed' }, follow: 'skipped' },
    });
    expect(t.sendActivity).not.toHaveBeenCalled();
    expect(t.rows()).toMatchObject([{ status: 'unsubscribed', followUri: before.followUri }]);
    expect(t.events()).toEqual(['relay.subscriptionRequested', 'relay.unsubscribed']);
  });

  it('同じリレーが先に追加されていたら、行もイベントも増やさず Follow も送らない', async () => {
    const t = setup();
    const added = await t.subscribe();
    t.sendActivity.mockClear();
    const missing = t.stale(undefined).resolve;
    const resolve = vi.fn(t.byActorUri.resolve).mockImplementationOnce(missing).mockImplementationOnce(missing);
    t.actorDocument.inbox = 'https://relay.example/other-inbox';

    expect(await t.request({ relayResolverByActorUri: { resolve } })).toMatchObject({
      ok: true,
      val: { relay: added, follow: 'skipped' },
    });

    expect(t.sendActivity).not.toHaveBeenCalled();
    expect(t.rows()).toHaveLength(1);
    expect(t.events()).toEqual(['relay.subscriptionRequested']);
  });
});

describe('リレーの Accept', () => {
  it('解除した後に届いた Accept では承認しない', async () => {
    const t = setup();
    const { relayId, followUri } = await t.subscribe();
    await t.unsubscribe(relayId);

    await t.receiveAccept(followUri);

    expect(t.rows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect(t.events()).not.toContain('relay.subscriptionAccepted');
  });

  it('承認待ちのリレーを追加し直した後に、先の Follow への Accept が届いても承認する', async () => {
    const t = setup();
    const first = await t.subscribe();
    await t.subscribe();

    await t.receiveAccept(first.followUri);

    expect(t.rows()).toMatchObject([{ status: 'accepted' }]);
  });

  it('読み込んだ後に解除されたリレーは、承認済みに戻さない', async () => {
    const t = setup();
    const before = await t.subscribe();
    await t.unsubscribe(before.relayId);

    await t.receiveAccept(before.followUri, t.stale(before));

    expect(t.rows()).toMatchObject([{ status: 'unsubscribed' }]);
    expect(t.events()).not.toContain('relay.subscriptionAccepted');
  });
});

describe('リレーの一覧', () => {
  it('URL が不正な行があっても、ほかのリレーを返す', async () => {
    const t = setup();
    const relay = await t.subscribe();
    await t.receiveAccept(relay.followUri);
    t.sqlite.exec(`INSERT INTO relays(relayId,inboxUrl,actorUri,status,createdAt)
      VALUES ('${RelayId.generate()}','/inbox','https://broken.example/actor','accepted',1)`);

    expect((await createD1AllRelaysResolver(t.db).resolve()).val).toMatchObject([{ relayId: relay.relayId }]);
    expect((await createD1AcceptedRelaysResolver(t.db).resolve()).val).toMatchObject([{ relayId: relay.relayId }]);
  });
});
