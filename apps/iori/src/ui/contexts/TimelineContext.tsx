import type { FC, PropsWithChildren } from 'hono/jsx';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { withEditOf } from '../api/status.ts';
import { homeFeedCursor, type HomeItem, mergeHomeFeed } from '../hooks/homeFeed.ts';
import { type HomeSnapshot, readHomeSnapshot, type ReadingAnchor } from '../hooks/homeSnapshot.ts';
import {
  useBlueskyAuthorModeration,
  type UseBlueskyAuthorModerationReturn,
} from '../hooks/useBlueskyAuthorModeration.ts';
import { useBlueskyBookmark, type UseBlueskyBookmarkReturn } from '../hooks/useBlueskyBookmark.ts';
import { useBlueskyDeletePost, type UseBlueskyDeletePostReturn } from '../hooks/useBlueskyDeletePost.ts';
import { useBlueskyLike, type UseBlueskyLikeReturn } from '../hooks/useBlueskyLike.ts';
import { useBlueskyQuoteDialog, type UseBlueskyQuoteDialogReturn } from '../hooks/useBlueskyQuoteDialog.ts';
import { useBlueskyReplyDialog, type UseBlueskyReplyDialogReturn } from '../hooks/useBlueskyReplyDialog.ts';
import { useBlueskyRepost, type UseBlueskyRepostReturn } from '../hooks/useBlueskyRepost.ts';
import { useBlueskyStatus, type UseBlueskyStatusReturn } from '../hooks/useBlueskyStatus.ts';
import { useEditDialog, type UseEditDialogReturn } from '../hooks/useEditDialog.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { usePostActions, type UsePostActionsReturn } from '../hooks/usePostActions.ts';
import { PULL_TO_REFRESH_THRESHOLD, usePullToRefresh, type UsePullToRefreshReturn } from '../hooks/usePullToRefresh.ts';
import { useQuoteDialog, type UseQuoteDialogReturn } from '../hooks/useQuoteDialog.ts';
import { type SavedReading, useReadingPosition, type UseReadingPositionReturn } from '../hooks/useReadingPosition.ts';
import { useReplyDialog, type UseReplyDialogReturn } from '../hooks/useReplyDialog.ts';
import { useReportPost, type UseReportPostReturn } from '../hooks/useReportPost.ts';
import { useThreadModal, type UseThreadModalReturn } from '../hooks/useThreadModal.ts';
import { type TimelineData, useTimeline, type UseTimelineReturn } from '../hooks/useTimeline.ts';
import { useUIState, type UseUIStateReturn } from '../hooks/useUIState.ts';
import { publishPostChange } from '../router/postChanges.ts';
import { useScreenState } from '../router/useScreenState.ts';

export type TimelineContextValue = Readonly<{
  timeline: UseTimelineReturn;
  data: TimelineData | null;
  items: readonly HomeItem[];
  actions: UsePostActionsReturn;
  blueskyLike: UseBlueskyLikeReturn;
  blueskyRepost: UseBlueskyRepostReturn;
  blueskyBookmark: UseBlueskyBookmarkReturn;
  blueskyReply: UseBlueskyReplyDialogReturn;
  blueskyQuote: UseBlueskyQuoteDialogReturn;
  blueskyModeration: UseBlueskyAuthorModerationReturn;
  blueskyDelete: UseBlueskyDeletePostReturn;
  blueskyStatus: UseBlueskyStatusReturn;
  thread: UseThreadModalReturn;
  reply: UseReplyDialogReturn;
  reportPost: UseReportPostReturn;
  quote: UseQuoteDialogReturn;
  edit: UseEditDialogReturn;
  ui: UseUIStateReturn;
  pullToRefresh: UsePullToRefreshReturn;
  pullThreshold: number;
  reading: UseReadingPositionReturn;
}>;

/** 保存した画面が残っていれば、localStorage は読まない */
const createSnapshotReader = () => {
  let snapshot: HomeSnapshot | undefined;
  let isRead = false;
  return (): HomeSnapshot | undefined => {
    if (!isRead) snapshot = readHomeSnapshot();
    isRead = true;
    return snapshot;
  };
};

const TimelineContext = createContext<TimelineContextValue | null>(null);

export const TimelineProvider: FC<PropsWithChildren> = ({ children }) => {
  const [snapshot] = useState(createSnapshotReader);
  const readAnchor = useRef<() => ReadingAnchor | undefined>(() => undefined);
  const timeline = useTimeline(snapshot, () => readAnchor.current?.()?.key);
  const thread = useThreadModal();
  const ui = useUIState();
  const blueskyStatus = useBlueskyStatus('home:blueskyStatus');

  const data = timeline.state.status === 'success' ? timeline.state.data : null;

  const reply = useReplyDialog({
    onReplySent: () => {
      timeline.reload();
    },
  });

  const quote = useQuoteDialog({
    onQuoted: () => {
      timeline.reload();
    },
  });

  const edit = useEditDialog({
    onEdited: (updated) => {
      const apply = (status: Status): Status => withEditOf(status, updated);
      publishPostChange({ kind: 'statusUpdated', postId: updated.id, update: apply });
      thread.updateThreadPost(updated.id, apply);
    },
  });

  const { reload } = timeline;
  const refreshTimeline = useCallback(async () => {
    await reload();
  }, [reload]);

  const actions = usePostActions({
    updateThreadPost: thread.updateThreadPost,
    refreshTimeline,
    onPostDeleted: thread.removeFromThread,
  });

  const reportPost = useReportPost();

  const blueskyLike = useBlueskyLike();
  const blueskyRepost = useBlueskyRepost();
  const blueskyBookmark = useBlueskyBookmark();
  const blueskyReply = useBlueskyReplyDialog();
  const blueskyQuote = useBlueskyQuoteDialog();
  const blueskyModeration = useBlueskyAuthorModeration();
  const blueskyDelete = useBlueskyDeletePost(undefined, { onCrosspostDeleted: thread.removeFromThread });

  const pullToRefresh = usePullToRefresh({
    onRefresh: async () => {
      const [result] = await Promise.all([timeline.refresh(), blueskyStatus.reload()]);
      return result;
    },
  });

  const items = useMemo(
    (): readonly HomeItem[] =>
      data === null
        ? []
        : mergeHomeFeed({
          statuses: data.statuses,
          hasMoreStatuses: data.nextMaxId !== undefined,
          bluesky: data.bluesky.items,
          hasMoreBluesky: data.bluesky.cursor !== undefined,
        }),
    [data],
  );

  const [savedReading, keepReading] = useScreenState<SavedReading>(
    'home:reading',
    () => ({ anchor: snapshot()?.anchor, heights: new Map() }),
  );
  const reading = useReadingPosition({ items, data, saved: savedReading, onLeave: keepReading });
  readAnchor.current = reading.readAnchor;

  useInfiniteScroll({
    nextCursor: data === null ? undefined : homeFeedCursor(data.nextMaxId, data.bluesky.cursor),
    onLoadMore: timeline.loadMore,
    isFirstPageSettled: timeline.isFirstPageSettled,
  });

  const value = useMemo(
    (): TimelineContextValue => ({
      timeline,
      data,
      items,
      actions,
      blueskyLike,
      blueskyRepost,
      blueskyBookmark,
      blueskyReply,
      blueskyQuote,
      blueskyModeration,
      blueskyDelete,
      blueskyStatus,
      thread,
      reply,
      reportPost,
      quote,
      edit,
      ui,
      pullToRefresh,
      pullThreshold: PULL_TO_REFRESH_THRESHOLD,
      reading,
    }),
    [
      timeline,
      data,
      items,
      actions,
      blueskyLike,
      blueskyRepost,
      blueskyBookmark,
      blueskyReply,
      blueskyQuote,
      blueskyModeration,
      blueskyDelete,
      blueskyStatus,
      thread,
      reply,
      reportPost,
      quote,
      edit,
      ui,
      pullToRefresh,
      reading,
    ],
  );

  return <TimelineContext.Provider value={value}>{children}</TimelineContext.Provider>;
};

/** hono は Provider の値が変わると、中の memo をすべて描き直す。値を読まない行はこの中に置く */
export const OutsideTimelineContext: FC<PropsWithChildren> = ({ children }) => (
  <TimelineContext.Provider value={null}>{children}</TimelineContext.Provider>
);

export const useTimelineContext = (): TimelineContextValue => {
  const ctx = useContext(TimelineContext);
  if (!ctx) {
    throw new Error('useTimelineContext must be used within TimelineProvider');
  }
  return ctx;
};
