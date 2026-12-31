import { useCallback } from 'hono/jsx';

import type { IoriBlueskyBookmarkResponse } from '../../adaptor/routes/workerIoriBlueskyBookmarkRouter.ts';
import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  blueskyBookmarkFailureMessage,
  bookmarkBlueskyPost,
  bookmarkBlueskyPostByUri,
  unbookmarkBlueskyPost,
  unbookmarkBlueskyPostByUri,
} from '../api/blueskyBookmarkClient.ts';
import { showToast } from '../components/toast.ts';
import { createLatestToggle, onPageLeave } from './latestToggle.ts';
import { runOptimisticBlueskyBookmark } from './optimisticBlueskyBookmark.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';
import { bookmarkActionLabel, toggleFailureMessage } from './toggleFailure.ts';
import { useBlueskyItemsChange } from './useBlueskyItemsChange.ts';

// 画面を移っても送信の順番を保つため、フックの外に置く
const bookmarkToggle = createLatestToggle<Readonly<{ bookmarked: boolean }>>(onPageLeave);

export type UseBlueskyBookmarkReturn = Readonly<{
  bookmark: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
  unbookmark: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
}>;

export type BlueskyBookmarkRequests = Readonly<{
  bookmark: (item: IoriBlueskyTimelineItemBody) => Promise<IoriBlueskyBookmarkResponse>;
  unbookmark: (item: IoriBlueskyTimelineItemBody) => Promise<IoriBlueskyBookmarkResponse>;
}>;

const FEED_ITEM_REQUESTS: BlueskyBookmarkRequests = {
  bookmark: (item) => bookmarkBlueskyPost(item.feedItemId),
  unbookmark: (item) => unbookmarkBlueskyPost(item.feedItemId),
};

export const BLUESKY_BOOKMARK_BY_URI_REQUESTS: BlueskyBookmarkRequests = {
  bookmark: (item) => bookmarkBlueskyPostByUri(item.uri),
  unbookmark: (item) => unbookmarkBlueskyPostByUri(item.uri),
};

export const useBlueskyBookmark = (
  shownItems?: BlueskyItemsUpdater,
  requests: BlueskyBookmarkRequests = FEED_ITEM_REQUESTS,
): UseBlueskyBookmarkReturn => {
  const updateItems = useBlueskyItemsChange(shownItems);
  const run = useCallback(
    async (item: IoriBlueskyTimelineItemBody, bookmarked: boolean) => {
      const outcome = await runOptimisticBlueskyBookmark({
        uri: item.uri,
        bookmarked,
        bookmark: () => requests.bookmark(item),
        unbookmark: () => requests.unbookmark(item),
        updateItems,
        toggle: bookmarkToggle,
      });
      const message = toggleFailureMessage(outcome, bookmarkActionLabel, blueskyBookmarkFailureMessage);
      if (message === undefined) return;
      console.error('Failed to toggle the Bluesky bookmark:', outcome);
      showToast(message, 'error');
    },
    [updateItems, requests],
  );

  const bookmark = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, true), [run]);
  const unbookmark = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, false), [run]);

  return { bookmark, unbookmark } as const;
};
