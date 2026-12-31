import type { Account, Poll, Status } from '../../adaptor/mastodon/entities.ts';
import { BLUESKY_ACCOUNT_ID_PREFIX } from '../../adaptor/mastodon/toBlueskyAccount.ts';
import { blueskyProfilePathOf, blueskyProfileUrlOfActor } from '../../helper/blueskyUrl.ts';

export const displayStatus = (status: Status): Status => status.reblog ?? status;

export const isLocalAccount = (account: Account): boolean => !account.acct.includes('@');

export const remoteUserPathOf = (account: Account): string | undefined =>
  isLocalAccount(account) ? undefined : `/remote-users/${account.id}`;

export const accountHandle = (account: Account): string => {
  if (account.id.startsWith(BLUESKY_ACCOUNT_ID_PREFIX) || !isLocalAccount(account)) return account.acct;
  try {
    return `${account.acct}@${new URL(account.uri).host}`;
  } catch {
    return account.acct;
  }
};

export const accountHref = (account: Account): string => {
  if (account.id.startsWith(BLUESKY_ACCOUNT_ID_PREFIX)) {
    const did = account.id.slice(BLUESKY_ACCOUNT_ID_PREFIX.length);
    return blueskyProfileUrlOfActor(did) === undefined ? '#' : blueskyProfilePathOf(did);
  }
  return isLocalAccount(account) ? `/users/${account.username}` : `/remote-users/${account.id}`;
};

export const statusHref = (status: Status): string =>
  isLocalAccount(status.account) ? `/users/${status.account.username}/posts/${status.id}` : status.uri;

export const detailHref = (status: Status): string =>
  isLocalAccount(status.account) ? statusHref(status) : `/posts/${status.id}`;

export const withFavourited = (status: Status, favourited: boolean): Status => ({
  ...status,
  favourited,
  reblog: status.reblog === null ? null : { ...status.reblog, favourited },
});

export const withBookmarked = (status: Status, bookmarked: boolean): Status => ({
  ...status,
  bookmarked,
  reblog: status.reblog === null ? null : { ...status.reblog, bookmarked },
});

export const withReblogged = (status: Status, reblogged: boolean): Status => ({
  ...status,
  reblogged,
  reblog: status.reblog === null ? null : { ...status.reblog, reblogged },
});

export const withFavouriteOf = (status: Status, source: Status): Status => {
  const { favourited, favourites_count } = displayStatus(source);
  if (status.reblog === null) return { ...status, favourited, favourites_count };
  return { ...status, favourited, reblog: { ...status.reblog, favourited, favourites_count } };
};

export const withRepostOf = (status: Status, source: Status): Status => {
  const { reblogged, reblogs_count } = displayStatus(source);
  if (status.reblog === null) return { ...status, reblogged, reblogs_count };
  return { ...status, reblogged, reblog: { ...status.reblog, reblogged, reblogs_count } };
};

export const withBookmarkOf = (status: Status, source: Status): Status =>
  withBookmarked(status, displayStatus(source).bookmarked);

const mapDisplayed = (status: Status, change: (post: Status) => Status): Status =>
  status.reblog === null ? change(status) : { ...status, reblog: change(status.reblog) };

export const withReactionsOf = (status: Status, source: Status): Status => {
  const { iori } = displayStatus(source);
  return mapDisplayed(status, (post) => ({
    ...post,
    iori: { ...(post.iori ?? { link_previews: [] }), reactions: iori?.reactions ?? [] },
  }));
};

/** 編集の応答は、送信中のいいねなどより古いことがある。本文だけを受け取り、反応は今の表示を残す */
export const withEditOf = (status: Status, source: Status): Status =>
  mapDisplayed(status, (post) => {
    const edited: Status = {
      ...displayStatus(source),
      favourited: post.favourited,
      favourites_count: post.favourites_count,
      reblogged: post.reblogged,
      reblogs_count: post.reblogs_count,
      bookmarked: post.bookmarked,
      replies_count: post.replies_count,
    };
    return withReactionsOf(edited, post);
  });

export const withPoll = (status: Status, poll: Poll): Status =>
  status.reblog === null ? { ...status, poll } : { ...status, reblog: { ...status.reblog, poll } };

export const updateStatusesByPostId = (
  statuses: readonly Status[],
  postId: string,
  updater: (status: Status) => Status,
): readonly Status[] => statuses.map((status) => displayStatus(status).id === postId ? updater(status) : status);

export const removeStatusesByPostId = (
  statuses: readonly Status[],
  postId: string,
): readonly Status[] => statuses.filter((status) => displayStatus(status).id !== postId);

export const removeStatusesByAccountId = (
  statuses: readonly Status[],
  accountId: string,
): readonly Status[] =>
  statuses.filter((status) => status.account.id !== accountId && displayStatus(status).account.id !== accountId);

/** 同じ投稿の行がほかにあれば自分のリポストの行を外し、無ければ元の投稿の行にする */
export const withRepostUndone = (
  statuses: readonly Status[],
  viewerAccountId: string | undefined,
  original: Status,
): readonly Status[] => {
  const isOwnRepost = (status: Status): boolean =>
    status.reblog?.id === original.id && status.account.id === viewerAccountId;
  const isShownElsewhere = statuses.some((status) => !isOwnRepost(status) && displayStatus(status).id === original.id);
  return statuses.flatMap((status) => {
    if (isOwnRepost(status)) return isShownElsewhere ? [] : [withRepostOf(displayStatus(status), original)];
    return displayStatus(status).id === original.id ? [withRepostOf(status, original)] : [status];
  });
};
