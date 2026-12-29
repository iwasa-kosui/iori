import type { Notification } from '../../adaptor/mastodon/entities.ts';

export const latestBlueskyNotificationAt = (notifications: readonly Notification[]): string | undefined => {
  let latest: number | undefined;
  for (const notification of notifications) {
    if (notification.iori?.bluesky === undefined) continue;
    const time = Date.parse(notification.created_at);
    if (!Number.isNaN(time) && (latest === undefined || time > latest)) latest = time;
  }
  return latest === undefined ? undefined : new Date(latest).toISOString();
};

/** 通知は新しい順に並ぶので、未読の件数ぶんを先頭から取る */
export const unreadNotificationIds = (
  notifications: readonly Notification[],
  unreadCount: number | undefined,
): ReadonlySet<string> => new Set(notifications.slice(0, unreadCount ?? 0).map((notification) => notification.id));
