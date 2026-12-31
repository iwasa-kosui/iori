import { describe, expect, it } from 'vitest';

import type { Account, Notification, Status } from '../../adaptor/mastodon/entities.ts';
import { NotificationFeed } from './notificationFeed.ts';

const like = (id: string, postId = 'post-1'): Notification =>
  ({
    id,
    type: 'favourite',
    created_at: '2026-01-02T00:00:00.000Z',
    account: { id: `account-${id}` } as Account,
    status: { id: postId } as Status,
  }) as Notification;

const page = (...items: Notification[]) => ({ items, nextMaxId: items.at(-1)?.id });

const appendAll = (feed: NotificationFeed, ...items: Notification[]) =>
  items.reduce((current, item) => NotificationFeed.append(current, page(item), current.nextMaxId ?? ''), feed);

describe('NotificationFeed', () => {
  it('行が増えない読み込みが3回続くと、自動の読み込みを止める', () => {
    const first = NotificationFeed.of('me', page(like('n9')), 0);
    const twice = appendAll(first, like('n8'), like('n7'));

    expect(NotificationFeed.canAutoLoad(twice)).toBe(true);
    expect(NotificationFeed.canAutoLoad(appendAll(twice, like('n6')))).toBe(false);
  });

  it('行が増えたら、数え直して自動の読み込みを再開する', () => {
    const stalled = appendAll(NotificationFeed.of('me', page(like('n9')), 0), like('n8'), like('n7'), like('n6'));

    expect(NotificationFeed.canAutoLoad(appendAll(stalled, like('n5', 'post-2')))).toBe(true);
  });

  it('最初のページより多い未読は、続きで読み込んだ分も同じ未読のまとまりに入る', () => {
    const feed = appendAll(NotificationFeed.of('me', page(like('n9'), like('n8')), 3), like('n7'));

    expect(NotificationFeed.entries(feed).map((entry) => [entry.type, entry.isUnread])).toEqual([['reactions', true]]);
  });

  describe('裏での更新', () => {
    const many = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, index) => like(`n${from - index + (to - from)}`, `post-${index}`));
    const ids = (feed: NotificationFeed) => feed.notifications.map(({ id }) => id);

    it('続きまで読み込んだ通知を残し、先頭にいれば新着を足す', () => {
      const loaded = NotificationFeed.of('me', { items: many(1, 60), nextMaxId: 'n1' }, 0);
      const latest = { items: [like('n61', 'post-x'), ...many(42, 60)], nextMaxId: 'n42' };

      const next = NotificationFeed.refresh(loaded, latest, 1, true);

      expect(ids(next)).toEqual(['n61', ...ids(loaded)]);
      expect(next.nextMaxId).toBe('n1');
      expect(NotificationFeed.entries(next).filter(({ isUnread }) => isUnread).map(({ key }) => key)).toEqual(['n61']);
    });

    it('読んでいる途中の新着は先頭に戻るまで見せず、既に見えている通知を未読にしない', () => {
      const loaded = NotificationFeed.of('me', { items: many(1, 60), nextMaxId: 'n1' }, 0);
      const latest = { items: [like('n61', 'post-x'), ...many(42, 60)], nextMaxId: 'n42' };

      const reading = NotificationFeed.refresh(loaded, latest, 1, false);

      expect(ids(reading)).toEqual(ids(loaded));
      expect(NotificationFeed.entries(reading).some(({ isUnread }) => isUnread)).toBe(false);
      expect(ids(NotificationFeed.showHeld(reading))).toEqual(['n61', ...ids(loaded)]);
    });
  });

  it('続きを待つ間に一覧が置き換わっていたら、古い続きを足さない', () => {
    const feed = NotificationFeed.of('me', page(like('n9')), 0);

    expect(NotificationFeed.append(feed, page(like('n3')), 'n4')).toBe(feed);
  });

  describe('既読の位置', () => {
    const shown = NotificationFeed.of('me', page(like('n2'), like('n1')), 0);
    const reading = NotificationFeed.refresh(shown, page(like('n3'), like('n2'), like('n1')), 1, false);

    it('見せていない新着がある間は決めず、見せた時点で新着の先頭にする', () => {
      expect(NotificationFeed.newestSeen(reading)).toBeUndefined();
      expect(NotificationFeed.newestSeen(NotificationFeed.showHeld(reading))?.id).toBe('n3');
    });

    it('消えた通知を外すのを待っているだけなら、サーバーに残る先頭にする', () => {
      const removed = NotificationFeed.refresh(shown, page(like('n1')), 0, false);

      expect(NotificationFeed.newestSeen(removed)?.id).toBe('n1');
    });

    it('画面を離れても、見せていない新着は未読のまま残す', () => {
      const returned = NotificationFeed.showHeld(NotificationFeed.seen(reading));

      expect(NotificationFeed.entries(returned).map(({ isUnread }) => isUnread)).toEqual([true, false]);
      expect(NotificationFeed.seen(shown).unreadCount).toBe(0);
    });
  });

  describe('投稿と人への操作', () => {
    const feed = NotificationFeed.of('me', page(like('n2'), like('n1', 'post-2')), 0);
    const ids = (changed: NotificationFeed) => changed.notifications.map(({ id }) => id);

    it('削除した投稿への通知を外す', () => {
      expect(ids(NotificationFeed.changePosts(feed, { kind: 'statusRemoved', postId: 'post-1' }))).toEqual(['n1']);
    });

    it('ブロックした人の通知を外し、ミュートした人の通知は残す', () => {
      const hide = (by: 'mute' | 'block') =>
        ids(NotificationFeed.changePosts(feed, { kind: 'accountHidden', accountId: 'account-n2', by }));

      expect(hide('block')).toEqual(['n1']);
      expect(hide('mute')).toEqual(['n2', 'n1']);
    });
  });
});
