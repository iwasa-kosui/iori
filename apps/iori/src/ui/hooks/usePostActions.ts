import { useCallback, useRef, useState } from 'hono/jsx';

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
import { withPoll, withUpdatedStatus } from '../api/status.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import { showToast } from '../components/toast.ts';
import { createLatestToggle, type LatestToggle } from './latestToggle.ts';
import { runOptimisticBookmark } from './optimisticBookmark.ts';
import { runExclusive, runOptimisticFavourite } from './optimisticFavourite.ts';
import { runOptimisticRepost } from './optimisticRepost.ts';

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
  updateTimelineItem: StatusUpdater;
  updateThreadPost?: StatusUpdater;
  updateRepostedItem?: StatusUpdater;
  onRepostUndone?: (original: Status) => void;
  removePost: (postId: string) => void;
  removeAccountPosts: (accountId: string) => void;
  refreshTimeline: () => Promise<void>;
  onPostDeleted?: (postId: string) => void;
}>;

export const usePostActions = ({
  updateTimelineItem,
  updateThreadPost,
  updateRepostedItem,
  onRepostUndone,
  removePost,
  removeAccountPosts,
  refreshTimeline,
  onPostDeleted,
}: UsePostActionsProps): UsePostActionsReturn => {
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [emojiReactingPostId, setEmojiReactingPostId] = useState<string | null>(null);
  const [myReactions, setMyReactions] = useState<Map<string, string[]>>(new Map());
  const favouriteToggleRef = useRef<LatestToggle>(null);
  const favouriteToggle = () => (favouriteToggleRef.current ??= createLatestToggle());
  const repostToggleRef = useRef<LatestToggle>(null);
  const repostToggle = () => (repostToggleRef.current ??= createLatestToggle());
  const bookmarkInFlightRef = useRef<Set<string>>(null);
  const bookmarkInFlight = () => (bookmarkInFlightRef.current ??= new Set<string>());

  const setLiked = useCallback(
    async (postId: string, favourited: boolean) => {
      try {
        await runOptimisticFavourite({
          postId,
          favourited,
          request: favourited ? favourite : unfavourite,
          reverseRequest: favourited ? unfavourite : favourite,
          updateTimelineItem,
          updateThreadPost,
          toggle: favouriteToggle(),
        });
      } catch (error) {
        const action = favourited ? 'いいね' : 'いいねの取り消し';
        console.error(`Failed: ${action}`, error);
        showToast(failureMessage(action, error), 'error');
      }
    },
    [updateTimelineItem, updateThreadPost],
  );
  const like = useCallback((postId: string) => setLiked(postId, true), [setLiked]);
  const undoLike = useCallback((postId: string) => setLiked(postId, false), [setLiked]);

  const bookmarkPost = useCallback(
    (postId: string) =>
      runExclusive(bookmarkInFlight(), postId, async () => {
        try {
          await runOptimisticBookmark({
            postId,
            bookmarked: true,
            request: bookmark,
            updateTimelineItem,
            updateThreadPost,
          });
        } catch (error) {
          console.error('Failed to bookmark:', error);
          showToast(failureMessage('ブックマーク', error), 'error');
        }
      }),
    [updateTimelineItem, updateThreadPost],
  );

  const undoBookmarkPost = useCallback(
    (postId: string) =>
      runExclusive(bookmarkInFlight(), postId, async () => {
        try {
          await runOptimisticBookmark({
            postId,
            bookmarked: false,
            request: unbookmark,
            updateTimelineItem,
            updateThreadPost,
          });
        } catch (error) {
          console.error('Failed to remove bookmark:', error);
          showToast(failureMessage('ブックマークの削除', error), 'error');
        }
      }),
    [updateTimelineItem, updateThreadPost],
  );

  const setReposted = useCallback(
    async (postId: string, reposted: boolean) => {
      try {
        await runOptimisticRepost({
          postId,
          reposted,
          reblog,
          unreblog,
          updateTimelineItem: updateRepostedItem,
          updateThreadPost,
          refreshTimeline,
          onRepostUndone,
          toggle: repostToggle(),
        });
      } catch (error) {
        const action = reposted ? 'リポスト' : 'リポストの取り消し';
        console.error(`Failed: ${action}`, error);
        showToast(failureMessage(action, error), 'error');
      }
    },
    [refreshTimeline, updateThreadPost, updateRepostedItem, onRepostUndone],
  );
  const repost = useCallback((postId: string) => setReposted(postId, true), [setReposted]);
  const undoRepost = useCallback((postId: string) => setReposted(postId, false), [setReposted]);

  const deletePost = useCallback(
    async (postId: string) => {
      setDeletingPostId(postId);
      try {
        await deleteStatus(postId);
        removePost(postId);
        onPostDeleted?.(postId);
      } catch (error) {
        console.error('Failed to delete:', error);
        showToast(failureMessage('削除', error), 'error');
      } finally {
        setDeletingPostId(null);
      }
    },
    [removePost, onPostDeleted],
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
        await mute(accountId);
        removeAccountPosts(accountId);
      } catch (error) {
        console.error('Failed to mute:', error);
        showToast(failureMessage('ミュート', error), 'error');
      }
    },
    [removeAccountPosts],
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
        await block(accountId);
        removeAccountPosts(accountId);
      } catch (error) {
        console.error('Failed to block:', error);
        showToast(failureMessage('ブロック', error), 'error');
      }
    },
    [removeAccountPosts],
  );

  const emojiReact = useCallback(async (postId: string, emoji: string) => {
    setEmojiReactingPostId(postId);
    try {
      const updated = await react(postId, emoji);
      updateTimelineItem(postId, (status) => withUpdatedStatus(status, updated));
      updateThreadPost?.(postId, (status) => withUpdatedStatus(status, updated));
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
      updateTimelineItem(postId, (status) => withUpdatedStatus(status, updated));
      updateThreadPost?.(postId, (status) => withUpdatedStatus(status, updated));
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
