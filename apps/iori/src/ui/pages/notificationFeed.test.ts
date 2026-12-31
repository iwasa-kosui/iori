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
});
