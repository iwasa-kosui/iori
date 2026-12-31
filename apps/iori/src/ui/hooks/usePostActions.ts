import { useCallback, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import {
  block,
  bookmark,
  deleteStatus,
  failureMessage,
  favourite,
  mute,
  react,
  reblog,
  unbookmark,
  unfavourite,
  unreact,
  unreblog,
  votePoll,
} from '../api/mastodonClient.ts';
import { withPoll, withReactionsOf } from '../api/status.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import { showToast } from '../components/toast.ts';
import { publishPostChange } from '../router/postChanges.ts';
import { createLatestToggle, onPageLeave } from './latestToggle.ts';
import { runOptimisticBookmark } from './optimisticBookmark.ts';
import { runOptimisticFavourite } from './optimisticFavourite.ts';
import { runOptimisticRepost } from './optimisticRepost.ts';
import { bookmarkActionLabel, likeActionLabel, repostActionLabel, toggleFailureMessage } from './toggleFailure.ts';

// 画面を移っても送信の順番を保つため、フックの外に置く
const favouriteToggle = createLatestToggle<Status>(onPageLeave);
const repostToggle = createLatestToggle<Status>(onPageLeave);
const bookmarkToggle = createLatestToggle<Status>(onPageLeave);

export type StatusUpdater = (
  postId: string,
  updater: (status: Status) => Status,
) => void;

export type ActionState = Readonly<{
  deletingPostId: string | null;
  emojiReactingPostId: string | null;
  myReactions: ReadonlyMap<string, readonly string[]>;
}>;

export type UsePostActionsReturn = Readonly<{
  actionState: ActionState;
  like: (postId: string) => Promise<void>;
  undoLike: (postId: string) => Promise<void>;
  bookmarkPost: (postId: string) => Promise<void>;
  undoBookmarkPost: (postId: string) => Promise<void>;
  repost: (postId: string) => Promise<void>;
  undoRepost: (postId: string) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  muteAccount: (accountId: string, acct: string) => Promise<void>;
  blockAccount: (accountId: string, acct: string) => Promise<void>;
  emojiReact: (postId: string, emoji: string) => Promise<void>;
  undoEmojiReact: (postId: string, emoji: string) => Promise<void>;
  vote: (postId: string, choices: readonly number[]) => Promise<void>;
}>;

type UsePostActionsProps = Readonly<{
  /** useScreenState で残さない一覧を持つ画面が渡す */
  updateStatus?: StatusUpdater;
  updateThreadPost?: StatusUpdater;
  refreshTimeline?: () => Promise<void>;
  onPostDeleted?: (postId: string) => void;
}>;

const resolved = async () => {};

export const usePostActions = ({
  updateStatus,
  updateThreadPost,
  refreshTimeline = resolved,
  onPostDeleted,
}: UsePostActionsProps): UsePostActionsReturn => {
  const updateTimelineItem: StatusUpdater = useCallback((postId, update) => {
    publishPostChange({ kind: 'statusUpdated', postId, update });
    updateStatus?.(postId, update);
  }, [updateStatus]);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [emojiReactingPostId, setEmojiReactingPostId] = useState<string | null>(null);
  const [myReactions, setMyReactions] = useState<Map<string, string[]>>(new Map());

  const setLiked = useCallback(
    async (postId: string, favourited: boolean) => {
      const outcome = await runOptimisticFavourite({
        postId,
        favourited,
        request: favourited ? favourite : unfavourite,
        reverseRequest: favourited ? unfavourite : favourite,
        updateTimelineItem,
        updateThreadPost,
        toggle: favouriteToggle,
      });
      const message = toggleFailureMessage(outcome, likeActionLabel, failureMessage);
      if (message === undefined) return;
      console.error('Failed to toggle the favourite:', outcome);
      showToast(message, 'error');
    },
    [updateTimelineItem, updateThreadPost],
  );
  const like = useCallback((postId: string) => setLiked(postId, true), [setLiked]);
  const undoLike = useCallback((postId: string) => setLiked(postId, false), [setLiked]);

  const setBookmarked = useCallback(
    async (postId: string, bookmarked: boolean) => {
      const outcome = await runOptimisticBookmark({
        postId,
        bookmarked,
        bookmark,
        unbookmark,
        updateTimelineItem,
        updateThreadPost,
        toggle: bookmarkToggle,
      });
      const message = toggleFailureMessage(outcome, bookmarkActionLabel, failureMessage);
      if (message === undefined) return;
      console.error('Failed to toggle the bookmark:', outcome);
      showToast(message, 'error');
    },
    [updateTimelineItem, updateThreadPost],
  );
  const bookmarkPost = useCallback((postId: string) => setBookmarked(postId, true), [setBookmarked]);
  const undoBookmarkPost = useCallback((postId: string) => setBookmarked(postId, false), [setBookmarked]);

  const setReposted = useCallback(
    async (postId: string, reposted: boolean) => {
      const outcome = await runOptimisticRepost({
        postId,
        reposted,
        reblog,
        unreblog,
        updateTimelineItem,
        updateThreadPost,
        refreshTimeline,
        onRepostMade: () => publishPostChange({ kind: 'repostMade', postId }),
        onRepostUndone: (original) => publishPostChange({ kind: 'repostUndone', original }),
        toggle: repostToggle,
      });
      const message = toggleFailureMessage(outcome, repostActionLabel, failureMessage);
      if (message === undefined) return;
      console.error('Failed to toggle the repost:', outcome);
      showToast(message, 'error');
    },
    [refreshTimeline, updateTimelineItem, updateThreadPost],
  );
  const repost = useCallback((postId: string) => setReposted(postId, true), [setReposted]);
  const undoRepost = useCallback((postId: string) => setReposted(postId, false), [setReposted]);

  const deletePost = useCallback(
    async (postId: string) => {
      setDeletingPostId(postId);
      try {
        await deleteStatus(postId);
        publishPostChange({ kind: 'statusRemoved', postId });
        onPostDeleted?.(postId);
      } catch (error) {
        console.error('Failed to delete:', error);
        showToast(failureMessage('削除', error), 'error');
      } finally {
        setDeletingPostId(null);
      }
    },
    [onPostDeleted],
  );

  const muteAccount = useCallback(
    async (accountId: string, acct: string) => {
      const confirmed = await confirmDialog({
        title: `@${acct} をミュートしますか？`,
        description: 'ミュートは相手のプロフィール画面で解除できます',
        confirmLabel: 'ミュート',
        tone: 'danger',
      });
      if (!confirmed) return;
      try {
        const { muting } = await mute(accountId);
        publishPostChange({ kind: 'accountHidden', accountId, by: 'mute' });
        publishPostChange({ kind: 'accountRelationChanged', accountId, relation: { isMuted: muting } });
      } catch (error) {
        console.error('Failed to mute:', error);
        showToast(failureMessage('ミュート', error), 'error');
      }
    },
    [],
  );

  const blockAccount = useCallback(
    async (accountId: string, acct: string) => {
      const confirmed = await confirmDialog({
        title: `@${acct} をブロックしますか？`,
        description: 'フォローとフォロワーの関係も解除されます。ブロックは相手のプロフィール画面で解除できます',
        confirmLabel: 'ブロック',
        tone: 'danger',
      });
      if (!confirmed) return;
      try {
        const { blocking, following } = await block(accountId);
        publishPostChange({ kind: 'accountHidden', accountId, by: 'block' });
        publishPostChange({
          kind: 'accountRelationChanged',
          accountId,
          relation: { isBlocked: blocking, isFollowing: following },
        });
      } catch (error) {
        console.error('Failed to block:', error);
        showToast(failureMessage('ブロック', error), 'error');
      }
    },
    [],
  );

  const emojiReact = useCallback(async (postId: string, emoji: string) => {
    setEmojiReactingPostId(postId);
    try {
      const updated = await react(postId, emoji);
      updateTimelineItem(postId, (status) => withReactionsOf(status, updated));
      updateThreadPost?.(postId, (status) => withReactionsOf(status, updated));
      setMyReactions((prev) => {
        const newMap = new Map(prev);
        const existing = newMap.get(postId) ?? [];
        if (!existing.includes(emoji)) {
          newMap.set(postId, [...existing, emoji]);
        }
        return newMap;
      });
    } catch (error) {
      console.error('Failed to react:', error);
      showToast(failureMessage('リアクション', error), 'error');
    } finally {
      setEmojiReactingPostId(null);
    }
  }, [updateTimelineItem, updateThreadPost]);

  const undoEmojiReact = useCallback(async (postId: string, emoji: string) => {
    setEmojiReactingPostId(postId);
    try {
      const updated = await unreact(postId, emoji);
      updateTimelineItem(postId, (status) => withReactionsOf(status, updated));
      updateThreadPost?.(postId, (status) => withReactionsOf(status, updated));
      setMyReactions((prev) => {
        const newMap = new Map(prev);
        const existing = newMap.get(postId) ?? [];
        newMap.set(
          postId,
          existing.filter((e) => e !== emoji),
        );
        return newMap;
      });
    } catch (error) {
      console.error('Failed to undo react:', error);
      showToast(failureMessage('リアクションの取り消し', error), 'error');
    } finally {
      setEmojiReactingPostId(null);
    }
  }, [updateTimelineItem, updateThreadPost]);

  const vote = useCallback(async (postId: string, choices: readonly number[]) => {
    const poll = await votePoll(postId, choices);
    updateTimelineItem(postId, (status) => withPoll(status, poll));
    updateThreadPost?.(postId, (status) => withPoll(status, poll));
  }, [updateTimelineItem, updateThreadPost]);

  return {
    actionState: {
      deletingPostId,
      emojiReactingPostId,
      myReactions,
    },
    like,
    undoLike,
    bookmarkPost,
    undoBookmarkPost,
    repost,
    undoRepost,
    deletePost,
    muteAccount,
    blockAccount,
    emojiReact,
    undoEmojiReact,
    vote,
  } as const;
};
