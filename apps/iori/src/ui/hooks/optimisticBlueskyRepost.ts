import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { createLatestToggle, type LatestToggle, type ToggleOutcome } from './latestToggle.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';

type BlueskyItems = readonly IoriBlueskyTimelineItemBody[];

export const withBlueskyReposted = (items: BlueskyItems, uri: string, reposted: boolean): BlueskyItems =>
  items.map((item) => item.uri === uri && item.reposted !== reposted ? { ...item, reposted } : item);

export const runOptimisticBlueskyRepost = async ({
  feedItemId,
  uri,
  reposted,
  request,
  reverseRequest = request,
  updateItems,
  toggle = createLatestToggle(),
}: Readonly<{
  feedItemId: string;
  uri: string;
  reposted: boolean;
  request: (feedItemId: string) => Promise<Readonly<{ reposted: boolean }>>;
  reverseRequest?: (feedItemId: string) => Promise<Readonly<{ reposted: boolean }>>;
  updateItems: BlueskyItemsUpdater;
  toggle?: LatestToggle<Readonly<{ reposted: boolean }>>;
}>): Promise<ToggleOutcome> => {
  const apply = (value: boolean) => updateItems((items) => withBlueskyReposted(items, uri, value));
  return toggle(uri, reposted, {
    apply,
    send: (value) => (value === reposted ? request : reverseRequest)(feedItemId),
    commit: (result) => updateItems((items) => withBlueskyReposted(items, uri, result.reposted)),
  });
};
