import { useCallback } from 'hono/jsx';

import type {
  IoriBlueskyLikeResponse,
  IoriBlueskyTimelineItemBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  blueskyFailureMessage,
  likeBlueskyPost,
  likeBlueskyPostByUri,
  unlikeBlueskyPost,
  unlikeBlueskyPostByUri,
} from '../api/mastodonClient.ts';
import { showToast } from '../components/toast.ts';
import { createLatestToggle, onPageLeave } from './latestToggle.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';
import { runOptimisticBlueskyLike } from './optimisticBlueskyLike.ts';
import { likeActionLabel, toggleFailureMessage } from './toggleFailure.ts';
import { useBlueskyItemsChange } from './useBlueskyItemsChange.ts';

// 画面を移っても送信の順番を保つため、フックの外に置く
const likeToggle = createLatestToggle<Readonly<{ liked: boolean }>>(onPageLeave);

export type UseBlueskyLikeReturn = Readonly<{
  like: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
  undoLike: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
}>;

export type BlueskyLikeRequests = Readonly<{
  like: (item: IoriBlueskyTimelineItemBody) => Promise<IoriBlueskyLikeResponse>;
  unlike: (item: IoriBlueskyTimelineItemBody) => Promise<IoriBlueskyLikeResponse>;
}>;

const FEED_ITEM_REQUESTS: BlueskyLikeRequests = {
  like: (item) => likeBlueskyPost(item.feedItemId),
  unlike: (item) => unlikeBlueskyPost(item.feedItemId),
};

export const BLUESKY_LIKE_BY_URI_REQUESTS: BlueskyLikeRequests = {
  like: (item) => likeBlueskyPostByUri(item.uri),
  unlike: (item) => unlikeBlueskyPostByUri(item.uri),
};

export const useBlueskyLike = (
  shownItems?: BlueskyItemsUpdater,
  requests: BlueskyLikeRequests = FEED_ITEM_REQUESTS,
): UseBlueskyLikeReturn => {
  const updateItems = useBlueskyItemsChange(shownItems);
  const run = useCallback(
    async (item: IoriBlueskyTimelineItemBody, liked: boolean) => {
      const send = (value: boolean) => () => (value ? requests.like(item) : requests.unlike(item));
      const outcome = await runOptimisticBlueskyLike({
        feedItemId: item.feedItemId,
        uri: item.uri,
        liked,
        request: send(liked),
        reverseRequest: send(!liked),
        updateItems,
        toggle: likeToggle,
      });
      const message = toggleFailureMessage(outcome, likeActionLabel, blueskyFailureMessage);
      if (message === undefined) return;
      console.error('Failed to toggle the Bluesky like:', outcome);
      showToast(message, 'error');
    },
    [updateItems, requests],
  );

  const like = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, true), [run]);
  const undoLike = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, false), [run]);

  return { like, undoLike } as const;
};
