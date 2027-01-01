import type { Status } from '../../adaptor/mastodon/entities.ts';
import { isNotFoundError, type StatusContext } from '../api/mastodonClient.ts';
import { displayStatus, isLocalAccount } from '../api/status.ts';
import { PostChange } from '../hooks/postChange.ts';

export type LocalPostThread =
  | Readonly<{ type: 'notFound' }>
  | Readonly<{ type: 'error'; message: string }>
  | Readonly<{
    type: 'loaded';
    currentPost: Status;
    ancestors: readonly Status[];
    descendants: readonly Status[];
    contextFailed: boolean;
  }>;

/** 画面に出す投稿と、その前後の返信 */
export type ShownThread = Readonly<{
  currentPost: Status;
  ancestors: readonly Status[];
  descendants: readonly Status[];
  /** 前後の返信を取得したか。一覧にあった投稿だけを先に出している間は false */
  hasContext: boolean;
  /** 相手のサーバーからの取り込みを終えたか */
  hasRemoteContext: boolean;
}>;

const ofPost = (currentPost: Status): ShownThread => ({
  currentPost,
  ancestors: [],
  descendants: [],
  hasContext: false,
  hasRemoteContext: false,
});

const mapStatuses = (
  thread: ShownThread,
  map: (statuses: readonly Status[]) => readonly Status[],
): ShownThread => {
  const currentPost = map([thread.currentPost])[0] ?? thread.currentPost;
  const ancestors = map(thread.ancestors);
  const descendants = map(thread.descendants);
  return currentPost === thread.currentPost && ancestors === thread.ancestors && descendants === thread.descendants
    ? thread
    : { ...thread, currentPost, ancestors, descendants };
};

export const ShownThread = {
  ofPost,
  mapStatuses,
  /** 返信だけを取得できなかったときは、前に取得した返信を残す */
  loaded: (
    shown: ShownThread | null,
    { currentPost, ancestors, descendants, contextFailed }: Extract<LocalPostThread, { type: 'loaded' }>,
  ): ShownThread =>
    contextFailed && shown !== null
      ? { ...shown, currentPost }
      : {
        currentPost,
        ancestors,
        descendants,
        hasContext: !contextFailed,
        hasRemoteContext: shown?.hasRemoteContext === true,
      },
  withContext: (shown: ShownThread | null, { ancestors, descendants }: StatusContext): ShownThread | null =>
    shown === null ? null : { ...shown, ancestors, descendants, hasContext: true },
  withRemoteContext: (shown: ShownThread | null): ShownThread | null => shown && { ...shown, hasRemoteContext: true },
  /** ミュートやブロックをしても、開いている投稿そのものは残す */
  changePosts: (shown: ShownThread | null, change: PostChange): ShownThread | null => {
    if (shown === null) return null;
    if (change.kind === 'statusRemoved' && displayStatus(shown.currentPost).id === change.postId) return null;
    return mapStatuses(shown, (statuses) => PostChange.applyToStatuses(statuses, change));
  },
} as const;

export const resolveLocalPostThread = (
  status: PromiseSettledResult<Status>,
  context: PromiseSettledResult<StatusContext>,
): LocalPostThread => {
  if (status.status === 'rejected') {
    return isNotFoundError(status.reason)
      ? { type: 'notFound' }
      : { type: 'error', message: status.reason instanceof Error ? status.reason.message : String(status.reason) };
  }
  if (context.status === 'rejected') {
    return { type: 'loaded', currentPost: status.value, ancestors: [], descendants: [], contextFailed: true };
  }
  return {
    type: 'loaded',
    currentPost: status.value,
    ancestors: context.value.ancestors,
    descendants: context.value.descendants,
    contextFailed: false,
  };
};

export const shouldReloadContext = (remote: Readonly<{ fetched: number }>): boolean => remote.fetched > 0;

export const showsRemoteContextLoading = (isLoadingRemoteContext: boolean, currentPost: Status | null): boolean =>
  isLoadingRemoteContext && currentPost !== null && !isLocalAccount(displayStatus(currentPost).account);
