import { IORI_EMOJI_REACTION_TYPE, type Notification } from '../../adaptor/mastodon/entities.ts';

export type ReactionKind = 'like' | 'like-via-repost' | 'repost' | 'repost-via-repost' | 'emoji';

export type ReactionEmoji = Readonly<{ emoji: string; url: string | null }>;

export type Reactor = Readonly<{
  account: Notification['account'];
  createdAt: string;
  emojis: readonly ReactionEmoji[];
}>;

export type NotificationEntry =
  | Readonly<{ type: 'single'; key: string; isUnread: boolean; notification: Notification }>
  | Readonly<{
    type: 'reactions';
    key: string;
    isUnread: boolean;
    kind: ReactionKind;
    latest: Notification;
    notifications: readonly Notification[];
    reactors: readonly Reactor[];
    emojis: readonly ReactionEmoji[];
  }>;

export const reactionKindOf = (notification: Notification): ReactionKind | undefined => {
  switch (notification.type) {
    case 'favourite':
      return notification.iori?.bluesky?.reason === 'like-via-repost' ? 'like-via-repost' : 'like';
    case 'reblog':
      return notification.iori?.bluesky?.reason === 'repost-via-repost' ? 'repost-via-repost' : 'repost';
    case IORI_EMOJI_REACTION_TYPE:
      return 'emoji';
    default:
      return undefined;
  }
};

const uniqueEmojis = (emojis: readonly ReactionEmoji[]): readonly ReactionEmoji[] => [
  ...new Map(emojis.map((emoji) => [`${emoji.emoji}\n${emoji.url ?? ''}`, emoji])).values(),
];

const emojisOf = (notification: Notification): readonly ReactionEmoji[] =>
  notification.iori?.emoji === undefined
    ? []
    : [{ emoji: notification.iori.emoji, url: notification.iori.url ?? null }];

const reactorsOf = (notifications: readonly Notification[]): readonly Reactor[] => {
  const byAccountId = new Map<string, Reactor>();
  for (const notification of notifications) {
    const reactor = byAccountId.get(notification.account.id);
    byAccountId.set(notification.account.id, {
      account: reactor?.account ?? notification.account,
      createdAt: reactor?.createdAt ?? notification.created_at,
      emojis: uniqueEmojis([...(reactor?.emojis ?? []), ...emojisOf(notification)]),
    });
  }
  return [...byAccountId.values()];
};

type Bucket = Readonly<{
  kind: ReactionKind | undefined;
  isUnread: boolean;
  notifications: [Notification, ...Notification[]];
}>;

/** 通知は新しい順に受け取り、まとまりは最新の通知の位置に置く */
export const groupNotifications = (
  notifications: readonly Notification[],
  unreadIds: ReadonlySet<string>,
): readonly NotificationEntry[] => {
  const buckets = new Map<string, Bucket>();
  for (const notification of notifications) {
    const isUnread = unreadIds.has(notification.id);
    const kind = reactionKindOf(notification);
    // 同時投稿への Bluesky の反応も status.id が iori の投稿 ID なので、Fediverse の反応と同じ鍵になる
    const target = notification.status?.id;
    const key = kind === undefined || target === undefined
      ? `single:${notification.id}`
      : `${isUnread ? 'unread' : 'read'}:${kind}:${target}`;
    const bucket = buckets.get(key);
    if (bucket === undefined) buckets.set(key, { kind, isUnread, notifications: [notification] });
    else bucket.notifications.push(notification);
  }
  return [...buckets].map(([key, { kind, isUnread, notifications: members }]): NotificationEntry => {
    const latest = members[0];
    if (kind === undefined || members.length === 1) {
      return { type: 'single', key: latest.id, isUnread, notification: latest };
    }
    const reactors = reactorsOf(members);
    return {
      type: 'reactions',
      key,
      isUnread,
      kind,
      latest,
      notifications: members,
      reactors,
      emojis: uniqueEmojis(reactors.flatMap((reactor) => reactor.emojis)),
    };
  });
};
