import type { Account, Notification, Status } from '../../adaptor/mastodon/entities.ts';
import type {
  IoriBlueskyActorBody,
  IoriBlueskyTimelineItemBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyProfilePathOf } from '../../helper/blueskyUrl.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { accountHandle, accountHref, displayStatus } from '../api/status.ts';
import { PostChange } from '../hooks/postChange.ts';
import { onShownDataCleared } from './shownData.ts';

const MAX_ENTRIES = 50;

export type KnownProfile = Readonly<{
  name: string;
  handle: string;
  avatarUrl: string | undefined;
  emojis: Account['emojis'];
}>;

type Recent<T> = ReadonlyMap<string, T>;

const withRecent = <T>(entries: Recent<T>, key: string, value: T): Recent<T> =>
  new Map([...[...entries].filter(([existing]) => existing !== key), [key, value] as const].slice(-MAX_ENTRIES));

type KnownContent = Readonly<{
  statuses: Recent<Status>;
  blueskyItems: Recent<IoriBlueskyTimelineItemBody>;
  /** プロフィールの画面のパスごと */
  profiles: Recent<KnownProfile>;
}>;

const ofAccount = (account: Account): KnownProfile => ({
  name: account.display_name.trim() === '' ? account.username : account.display_name,
  handle: accountHandle(account),
  avatarUrl: safeUrl(account.avatar),
  emojis: account.emojis,
});

export const KnownProfile = { ofAccount } as const;

export const KnownContent = {
  empty: { statuses: new Map(), blueskyItems: new Map(), profiles: new Map() } as KnownContent,
  withProfile: (known: KnownContent, path: string, profile: KnownProfile): KnownContent => ({
    ...known,
    profiles: withRecent(known.profiles, path, profile),
  }),
  withAccount: (known: KnownContent, account: Account): KnownContent =>
    KnownContent.withProfile(known, accountHref(account), ofAccount(account)),
  withStatus: (known: KnownContent, status: Status): KnownContent => {
    const post = displayStatus(status);
    return KnownContent.withAccount({ ...known, statuses: withRecent(known.statuses, post.id, post) }, post.account);
  },
  withBlueskyActor: (
    known: KnownContent,
    { handle, displayName, avatar }: Pick<IoriBlueskyActorBody, 'handle' | 'displayName' | 'avatar'>,
    path: string,
  ): KnownContent =>
    KnownContent.withProfile(known, path, {
      name: displayName ?? handle,
      handle,
      avatarUrl: safeUrl(avatar),
      emojis: [],
    }),
  withBlueskyItem: (known: KnownContent, item: IoriBlueskyTimelineItemBody): KnownContent =>
    KnownContent.withBlueskyActor(
      { ...known, blueskyItems: withRecent(known.blueskyItems, item.uri, item) },
      { handle: item.authorHandle, displayName: item.authorDisplayName, avatar: item.authorAvatar },
      blueskyProfilePathOf(item.authorDid),
    ),
  changePosts: (known: KnownContent, change: PostChange): KnownContent => ({
    ...known,
    statuses: new Map(
      PostChange.applyToStatuses([...known.statuses.values()], change).map((status) => [status.id, status]),
    ),
    blueskyItems: new Map(
      PostChange.applyToBlueskyItems([...known.blueskyItems.values()], change).map((item) => [item.uri, item]),
    ),
  }),
} as const;

let known = KnownContent.empty;

/** 一覧で押した投稿とアカウント。詳細の画面が、応答を待つ間に出す */
export const knownContent = {
  rememberStatus: (status: Status): void => {
    known = KnownContent.withStatus(known, status);
  },
  rememberNotifications: (notifications: readonly Notification[]): void => {
    known = notifications.reduce((current, { account, status }) => {
      const next = KnownContent.withAccount(current, account);
      return status == null ? next : KnownContent.withStatus(next, status);
    }, known);
  },
  rememberAccount: (account: Account): void => {
    known = KnownContent.withAccount(known, account);
  },
  rememberBlueskyItem: (item: IoriBlueskyTimelineItemBody): void => {
    known = KnownContent.withBlueskyItem(known, item);
  },
  rememberBlueskyActor: (actor: Parameters<typeof KnownContent.withBlueskyActor>[1], path: string): void => {
    known = KnownContent.withBlueskyActor(known, actor, path);
  },
  status: (postId: string): Status | undefined => known.statuses.get(postId),
  blueskyItem: (uri: string): IoriBlueskyTimelineItemBody | undefined => known.blueskyItems.get(uri),
  profile: (path: string): KnownProfile | undefined => known.profiles.get(path),
  changePosts: (change: PostChange): void => {
    known = KnownContent.changePosts(known, change);
  },
} as const;

onShownDataCleared(() => {
  known = KnownContent.empty;
});
