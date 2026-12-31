import type { Notification } from '../../adaptor/mastodon/entities.ts';
import { appendUniqueById } from '../hooks/appendUnique.ts';
import { groupNotifications, type NotificationEntry } from './notificationGroups.ts';
import { unreadNotificationIds } from './notificationSeen.ts';

const MAX_STALLED_LOADS = 3;

export type NotificationFeed = Readonly<{
  username: string;
  notifications: readonly Notification[];
  nextMaxId: string | undefined;
  unreadCount: number;
  stalledLoads: number;
}>;

type Page = Readonly<{ items: readonly Notification[]; nextMaxId: string | undefined }>;

const entries = (feed: NotificationFeed): readonly NotificationEntry[] =>
  groupNotifications(feed.notifications, unreadNotificationIds(feed.notifications, feed.unreadCount));

export const NotificationFeed = {
  of: (username: string, page: Page, unreadCount: number): NotificationFeed => ({
    username,
    notifications: page.items,
    nextMaxId: page.nextMaxId,
    unreadCount,
    stalledLoads: 0,
  }),
  append: (feed: NotificationFeed, page: Page, maxId: string): NotificationFeed => {
    const next: NotificationFeed = {
      ...feed,
      notifications: appendUniqueById(feed.notifications, page.items),
      nextMaxId: page.items.length === 0 || page.nextMaxId === maxId ? undefined : page.nextMaxId,
    };
    return { ...next, stalledLoads: entries(next).length > entries(feed).length ? 0 : feed.stalledLoads + 1 };
  },
  entries,
  // まとめで行が増えないと末尾が画面内に残り、自動の読み込みが止まらない
  canAutoLoad: (feed: NotificationFeed): boolean => feed.stalledLoads < MAX_STALLED_LOADS,
} as const;
