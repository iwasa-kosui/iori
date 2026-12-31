import type { Notification } from '../../adaptor/mastodon/entities.ts';
import { BLUESKY_ACCOUNT_ID_PREFIX } from '../../adaptor/mastodon/toBlueskyAccount.ts';
import { appendUniqueById } from '../hooks/appendUnique.ts';
import { PostChange } from '../hooks/postChange.ts';
import { RefreshedList } from '../hooks/refreshedList.ts';
import { groupNotifications, type NotificationEntry } from './notificationGroups.ts';
import { unreadNotificationIds } from './notificationSeen.ts';

const MAX_STALLED_LOADS = 3;

type Page = Readonly<{ items: readonly Notification[]; nextMaxId: string | undefined }>;

export type NotificationFeed = Readonly<{
  username: string;
  notifications: readonly Notification[];
  nextMaxId: string | undefined;
  unreadCount: number;
  stalledLoads: number;
  held: Page | undefined;
}>;

const notificationKey = (notification: Notification): string => notification.id;

const listPageOf = (page: Page) => ({ items: page.items, cursor: page.nextMaxId });

const listOf = (feed: NotificationFeed): RefreshedList<Notification> => ({
  items: feed.notifications,
  cursor: feed.nextMaxId,
  held: feed.held === undefined ? undefined : listPageOf(feed.held),
});

const withList = (feed: NotificationFeed, list: RefreshedList<Notification>): NotificationFeed => ({
  ...feed,
  notifications: list.items,
  nextMaxId: list.cursor,
  held: list.held === undefined ? undefined : { items: list.held.items, nextMaxId: list.held.cursor },
});

const newNotifications = (feed: NotificationFeed): readonly Notification[] =>
  RefreshedList.newItems(listOf(feed), notificationKey);

/** まだ見せていない新着の分は、見せている通知の未読に数えない */
const shownUnreadCount = (feed: NotificationFeed): number =>
  Math.max(0, feed.unreadCount - newNotifications(feed).length);

const entries = (feed: NotificationFeed): readonly NotificationEntry[] =>
  groupNotifications(feed.notifications, unreadNotificationIds(feed.notifications, shownUnreadCount(feed)));

const changedNotification = (notification: Notification, change: PostChange): readonly Notification[] => {
  if (change.kind === 'accountHidden') {
    // サーバーは、ミュートした人の通知を隠さない
    return change.by === 'block' && notification.account.id === change.accountId ? [] : [notification];
  }
  if (change.kind === 'blueskyActorHidden') {
    return notification.account.id === `${BLUESKY_ACCOUNT_ID_PREFIX}${change.did}` ? [] : [notification];
  }
  if (notification.status === undefined || notification.status === null) return [notification];
  const [status] = PostChange.applyToStatuses([notification.status], change);
  if (status === undefined) return [];
  return [status === notification.status ? notification : { ...notification, status }];
};

export const NotificationFeed = {
  of: (username: string, page: Page, unreadCount: number): NotificationFeed => ({
    username,
    notifications: page.items,
    nextMaxId: page.nextMaxId,
    unreadCount,
    stalledLoads: 0,
    held: undefined,
  }),
  refresh: (feed: NotificationFeed, page: Page, unreadCount: number, isAtTop: boolean): NotificationFeed =>
    withList(
      { ...feed, unreadCount },
      RefreshedList.refresh(listOf(feed), listPageOf(page), notificationKey, isAtTop),
    ),
  showHeld: (feed: NotificationFeed): NotificationFeed =>
    withList(feed, RefreshedList.showHeld(listOf(feed), notificationKey)),
  /** 開き直したときに、前に見た通知を未読として出さない */
  seen: (feed: NotificationFeed): NotificationFeed => {
    const seenCount = shownUnreadCount(feed);
    return seenCount === 0 ? feed : { ...feed, unreadCount: feed.unreadCount - seenCount };
  },
  newNotifications,
  /** 既読の位置にする通知。見せていない新着がある間は決めない */
  newestSeen: (feed: NotificationFeed): Notification | undefined =>
    newNotifications(feed).length > 0 ? undefined : (feed.held?.items ?? feed.notifications)[0],
  changePosts: (feed: NotificationFeed, change: PostChange): NotificationFeed => {
    const list = listOf(feed);
    const next = RefreshedList.mapItems(list, (items) => {
      const changed = items.flatMap((item) => changedNotification(item, change));
      return changed.length === items.length && changed.every((item, index) => item === items[index]) ? items : changed;
    });
    return next === list ? feed : withList(feed, next);
  },
  append: (feed: NotificationFeed, page: Page, maxId: string): NotificationFeed => {
    if (feed.nextMaxId !== maxId) return feed;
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
