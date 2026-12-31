import { useCallback, useRef } from 'hono/jsx';

import type {
  IoriBlueskyRepostResponse,
  IoriBlueskyTimelineItemBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  blueskyFailureMessage,
  repostBlueskyPost,
  repostBlueskyPostByUri,
  undoRepostBlueskyPost,
  undoRepostBlueskyPostByUri,
} from '../api/mastodonClient.ts';
import { showToast } from '../components/toast.ts';
import { createLatestToggle, type LatestToggle } from './latestToggle.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';
import { runOptimisticBlueskyRepost } from './optimisticBlueskyRepost.ts';

export type UseBlueskyRepostReturn = Readonly<{
  repost: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
  undoRepost: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
}>;

export type BlueskyRepostRequests = Readonly<{
  repost: (item: IoriBlueskyTimelineItemBody) => Promise<IoriBlueskyRepostResponse>;
  undoRepost: (item: IoriBlueskyTimelineItemBody) => Promise<IoriBlueskyRepostResponse>;
}>;

const FEED_ITEM_REQUESTS: BlueskyRepostRequests = {
  repost: (item) => repostBlueskyPost(item.feedItemId),
  undoRepost: (item) => undoRepostBlueskyPost(item.feedItemId),
};

export const BLUESKY_REPOST_BY_URI_REQUESTS: BlueskyRepostRequests = {
  repost: (item) => repostBlueskyPostByUri(item.uri),
  undoRepost: (item) => undoRepostBlueskyPostByUri(item.uri),
};

export const useBlueskyRepost = (
  updateItems: BlueskyItemsUpdater,
  requests: BlueskyRepostRequests = FEED_ITEM_REQUESTS,
): UseBlueskyRepostReturn => {
  const toggleRef = useRef<LatestToggle>(null);
  const toggle = () => (toggleRef.current ??= createLatestToggle());

  const run = useCallback(
    async (item: IoriBlueskyTimelineItemBody, reposted: boolean) => {
      const send = (value: boolean) => () => (value ? requests.repost(item) : requests.undoRepost(item));
      try {
        await runOptimisticBlueskyRepost({
          feedItemId: item.feedItemId,
          uri: item.uri,
          reposted,
          request: send(reposted),
          reverseRequest: send(!reposted),
          updateItems,
          toggle: toggle(),
        });
      } catch (error) {
        const action = reposted ? 'リポスト' : 'リポストの取り消し';
        console.error(`Failed: ${action}`, error);
        showToast(blueskyFailureMessage(action, error), 'error');
      }
    },
    [updateItems, requests],
  );

  const repost = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, true), [run]);
  const undoRepost = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, false), [run]);

  return { repost, undoRepost } as const;
};
