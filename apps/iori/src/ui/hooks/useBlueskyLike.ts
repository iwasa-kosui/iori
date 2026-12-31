import { useCallback, useRef } from 'hono/jsx';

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
import { createLatestToggle, type LatestToggle } from './latestToggle.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';
import { runOptimisticBlueskyLike } from './optimisticBlueskyLike.ts';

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
  updateItems: BlueskyItemsUpdater,
  requests: BlueskyLikeRequests = FEED_ITEM_REQUESTS,
): UseBlueskyLikeReturn => {
  const toggleRef = useRef<LatestToggle>(null);
  const toggle = () => (toggleRef.current ??= createLatestToggle());

  const run = useCallback(
    async (item: IoriBlueskyTimelineItemBody, liked: boolean) => {
      const send = (value: boolean) => () => (value ? requests.like(item) : requests.unlike(item));
      try {
        await runOptimisticBlueskyLike({
          feedItemId: item.feedItemId,
          uri: item.uri,
          liked,
          request: send(liked),
          reverseRequest: send(!liked),
          updateItems,
          toggle: toggle(),
        });
      } catch (error) {
        const action = liked ? 'いいね' : 'いいねの取り消し';
        console.error(`Failed: ${action}`, error);
        showToast(blueskyFailureMessage(action, error), 'error');
      }
    },
    [updateItems, requests],
  );

  const like = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, true), [run]);
  const undoLike = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, false), [run]);

  return { like, undoLike } as const;
};
