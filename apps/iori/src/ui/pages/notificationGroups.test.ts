import { describe, expect, it } from 'vitest';

import type { Account, Notification, Status } from '../../adaptor/mastodon/entities.ts';
import { groupNotifications, type NotificationEntry } from './notificationGroups.ts';

const account = (id: string): Account => ({ id }) as Account;

const notification = (
  id: string,
  from: string,
  overrides: Partial<Notification> = {},
): Notification =>
  ({
    id,
    type: 'favourite',
    created_at: `2026-01-02T00:00:${id.slice(1).padStart(2, '0')}.000Z`,
    account: account(from),
    status: { id: 'post-1' } as Status,
    ...overrides,
  }) as Notification;

const blueskyLike = (id: string, from: string, statusId: string): Notification =>
  notification(id, from, {
    status: { id: statusId } as Status,
    iori: { bluesky: { reason: 'like', url: 'https://bsky.app/profile/did:plc:me/post/1' } },
  });

const group = (notifications: readonly Notification[], unread: readonly string[] = []) =>
  groupNotifications(notifications, new Set(unread));

const summary = (entries: readonly NotificationEntry[]) =>
  entries.map((entry) =>
    entry.type === 'single'
      ? [entry.notification.id]
      : [...entry.notifications.map(({ id }) => id)]
  );

const reactorIds = (entry: NotificationEntry | undefined) =>
  entry?.type === 'reactions' ? entry.reactors.map((reactor) => reactor.account.id) : undefined;

describe('groupNotifications', () => {
  it('1件だけの反応は、まとめずに通知のまま返す', () => {
    expect(group([notification('n1', 'a')]).map((entry) => entry.type)).toEqual(['single']);
  });

  it('同じ投稿へのいいねは、間に別の通知があっても最新の位置にまとめる', () => {
    const entries = group([
      notification('n4', 'a'),
      notification('n3', 'x', { type: 'follow', status: undefined }),
      notification('n2', 'b'),
      notification('n1', 'c', { status: { id: 'post-2' } as Status }),
    ]);

    expect(summary(entries)).toEqual([['n4', 'n2'], ['n3'], ['n1']]);
    expect(reactorIds(entries[0])).toEqual(['a', 'b']);
  });

  it('3人以上の反応は、新しい順に人を並べる', () => {
    const [entry] = group([notification('n3', 'c'), notification('n2', 'b'), notification('n1', 'a')]);

    expect(reactorIds(entry)).toEqual(['c', 'b', 'a']);
  });

  it('種類が違う反応、返信、メンションはまとめない', () => {
    const entries = group([
      notification('n5', 'a'),
      notification('n4', 'b', { type: 'reblog' }),
      notification('n3', 'c', { type: 'mention' }),
      notification('n2', 'd', { type: 'mention' }),
      notification('n1', 'e', {
        iori: { bluesky: { reason: 'like-via-repost', url: 'https://bsky.app/profile/did:plc:me' } },
      }),
    ]);

    expect(summary(entries)).toEqual([['n5'], ['n4'], ['n3'], ['n2'], ['n1']]);
  });

  it('続きを読み込んだ通知は、既存のまとまりに加わる', () => {
    const firstPage = [notification('n3', 'a'), notification('n2', 'x', { type: 'follow', status: undefined })];
    const [before] = group(firstPage);
    const [after] = group([...firstPage, notification('n1', 'b')]);

    expect(before?.type).toBe('single');
    expect(reactorIds(after)).toEqual(['a', 'b']);
  });

  it('未読と既読は、同じ投稿でも分ける', () => {
    const entries = group(
      [notification('n4', 'a'), notification('n3', 'b'), notification('n2', 'c'), notification('n1', 'd')],
      ['n4', 'n3'],
    );

    expect(summary(entries)).toEqual([['n4', 'n3'], ['n2', 'n1']]);
    expect(entries.map((entry) => entry.isUnread)).toEqual([true, false]);
  });

  it('既読の表示が未読に変わっても、まとまりの鍵は変わらない', () => {
    const notifications = [notification('n2', 'a'), notification('n1', 'b')];

    expect(group(notifications, ['n2', 'n1']).map((entry) => entry.key))
      .toEqual(group(notifications).map((entry) => entry.key));
  });

  it('同じ人の複数のリアクションは1人と数え、絵文字は重複なく集める', () => {
    const react = (id: string, from: string, emoji: string) =>
      notification(id, from, { type: 'iori:emoji_reaction', iori: { emoji, url: null } });
    const [entry] = group([react('n3', 'a', '🎉'), react('n2', 'b', '👍'), react('n1', 'a', '👍')]);

    expect(reactorIds(entry)).toEqual(['a', 'b']);
    expect(entry?.type === 'reactions' ? entry.emojis.map(({ emoji }) => emoji) : []).toEqual(['🎉', '👍']);
    expect(entry?.type === 'reactions' ? entry.reactors[0]?.createdAt : undefined).toBe('2026-01-02T00:00:03.000Z');
  });

  it('対象の投稿が無い通知はまとめない', () => {
    const entries = group([
      notification('n2', 'a', { status: undefined }),
      notification('n1', 'b', { status: undefined }),
    ]);

    expect(summary(entries)).toEqual([['n2'], ['n1']]);
  });

  it('投稿が消えた Bluesky の反応どうしは、Bluesky の投稿ごとにまとめる', () => {
    const entries = group([
      blueskyLike('n3', 'a', 'bluesky:at://did:plc:me/app.bsky.feed.post/1'),
      blueskyLike('n2', 'b', 'bluesky:at://did:plc:me/app.bsky.feed.post/2'),
      blueskyLike('n1', 'c', 'bluesky:at://did:plc:me/app.bsky.feed.post/1'),
    ]);

    expect(summary(entries)).toEqual([['n3', 'n1'], ['n2']]);
  });

  it('同時投稿への Bluesky と Fediverse のいいねは、1つにまとめる', () => {
    const entries = group([blueskyLike('n2', 'bluesky:did:plc:carol', 'post-1'), notification('n1', 'a')]);

    expect(reactorIds(entries[0])).toEqual(['bluesky:did:plc:carol', 'a']);
  });
});
