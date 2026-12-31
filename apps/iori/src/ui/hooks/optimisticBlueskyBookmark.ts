import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { createLatestToggle, type LatestToggle, type ToggleOutcome } from './latestToggle.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';

type BlueskyItems = readonly IoriBlueskyTimelineItemBody[];
type BookmarkResult = Readonly<{ bookmarked: boolean }>;

export const withBlueskyBookmarked = (items: BlueskyItems, uri: string, bookmarked: boolean): BlueskyItems =>
  items.map((item) => item.uri === uri && item.bookmarked !== bookmarked ? { ...item, bookmarked } : item);

export const runOptimisticBlueskyBookmark = async ({
  uri,
  bookmarked,
  bookmark,
  unbookmark,
  updateItems,
  toggle = createLatestToggle(),
}: Readonly<{
  uri: string;
  bookmarked: boolean;
  bookmark: () => Promise<BookmarkResult>;
  unbookmark: () => Promise<BookmarkResult>;
  updateItems: BlueskyItemsUpdater;
  toggle?: LatestToggle<BookmarkResult>;
}>): Promise<ToggleOutcome> => {
  const apply = (value: boolean) => updateItems((items) => withBlueskyBookmarked(items, uri, value));
  return toggle(uri, bookmarked, {
    apply,
    send: (value) => (value ? bookmark : unbookmark)(),
    commit: (result) => apply(result.bookmarked),
  });
};
