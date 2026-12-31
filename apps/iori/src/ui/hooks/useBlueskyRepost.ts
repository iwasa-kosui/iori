import { useCallback } from 'hono/jsx';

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
import { createLatestToggle, onPageLeave } from './latestToggle.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';
import { runOptimisticBlueskyRepost } from './optimisticBlueskyRepost.ts';
import { repostActionLabel, toggleFailureMessage } from './toggleFailure.ts';
import { useBlueskyItemsChange } from './useBlueskyItemsChange.ts';

// 画面を移っても送信の順番を保つため、フックの外に置く
const repostToggle = createLatestToggle<Readonly<{ reposted: boolean }>>(onPageLeave);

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
  shownItems?: BlueskyItemsUpdater,
  requests: BlueskyRepostRequests = FEED_ITEM_REQUESTS,
): UseBlueskyRepostReturn => {
  const updateItems = useBlueskyItemsChange(shownItems);
  const run = useCallback(
    async (item: IoriBlueskyTimelineItemBody, reposted: boolean) => {
      const send = (value: boolean) => () => (value ? requests.repost(item) : requests.undoRepost(item));
      const outcome = await runOptimisticBlueskyRepost({
        feedItemId: item.feedItemId,
        uri: item.uri,
        reposted,
        request: send(reposted),
        reverseRequest: send(!reposted),
        updateItems,
        toggle: repostToggle,
      });
      const message = toggleFailureMessage(outcome, repostActionLabel, blueskyFailureMessage);
      if (message === undefined) return;
      console.error('Failed to toggle the Bluesky repost:', outcome);
      showToast(message, 'error');
    },
    [updateItems, requests],
  );

  const repost = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, true), [run]);
  const undoRepost = useCallback((item: IoriBlueskyTimelineItemBody) => run(item, false), [run]);

  return { repost, undoRepost } as const;
};
