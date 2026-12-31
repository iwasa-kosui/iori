import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { createLatestToggle, type LatestToggle, type ToggleOutcome } from './latestToggle.ts';

type BlueskyItems = readonly IoriBlueskyTimelineItemBody[];

export type BlueskyItemsUpdater = (updater: (items: BlueskyItems) => BlueskyItems) => void;

export const withBlueskyLiked = (items: BlueskyItems, uri: string, liked: boolean): BlueskyItems =>
  items.map((item) => item.uri === uri && item.liked !== liked ? { ...item, liked } : item);

export const runOptimisticBlueskyLike = async ({
  feedItemId,
  uri,
  liked,
  request,
  reverseRequest = request,
  updateItems,
  toggle = createLatestToggle(),
}: Readonly<{
  feedItemId: string;
  uri: string;
  liked: boolean;
  request: (feedItemId: string) => Promise<Readonly<{ liked: boolean }>>;
  reverseRequest?: (feedItemId: string) => Promise<Readonly<{ liked: boolean }>>;
  updateItems: BlueskyItemsUpdater;
  toggle?: LatestToggle<Readonly<{ liked: boolean }>>;
}>): Promise<ToggleOutcome> => {
  const apply = (value: boolean) => updateItems((items) => withBlueskyLiked(items, uri, value));
  return toggle(uri, liked, {
    apply,
    send: (value) => (value === liked ? request : reverseRequest)(feedItemId),
    commit: (result) => updateItems((items) => withBlueskyLiked(items, uri, result.liked)),
  });
};
