import type { Status } from '../../adaptor/mastodon/entities.ts';
import { withBookmarked, withBookmarkOf } from '../api/status.ts';
import { createLatestToggle, type LatestToggle, type ToggleOutcome } from './latestToggle.ts';

type StatusUpdater = (
  postId: string,
  updater: (status: Status) => Status,
) => void;

export const runOptimisticBookmark = async ({
  postId,
  bookmarked,
  bookmark,
  unbookmark,
  updateTimelineItem,
  updateThreadPost,
  toggle = createLatestToggle(),
}: Readonly<{
  postId: string;
  bookmarked: boolean;
  bookmark: (postId: string) => Promise<Status>;
  unbookmark: (postId: string) => Promise<Status>;
  updateTimelineItem: StatusUpdater;
  updateThreadPost?: StatusUpdater;
  toggle?: LatestToggle<Status>;
}>): Promise<ToggleOutcome> => {
  const update = (updater: (status: Status) => Status) => {
    updateTimelineItem(postId, updater);
    updateThreadPost?.(postId, updater);
  };
  return toggle(postId, bookmarked, {
    apply: (value) => update((status) => withBookmarked(status, value)),
    send: (value) => (value ? bookmark : unbookmark)(postId),
    commit: (updated) => update((status) => withBookmarkOf(status, updated)),
  });
};
