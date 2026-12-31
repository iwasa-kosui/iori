import type { Status } from '../../adaptor/mastodon/entities.ts';
import { displayStatus, withFavourited, withFavouriteOf } from '../api/status.ts';
import { createLatestToggle, type LatestToggle, type ToggleOutcome } from './latestToggle.ts';

type StatusUpdater = (
  postId: string,
  updater: (status: Status) => Status,
) => void;

const withFavouritesCountDelta = (status: Status, delta: number): Status => ({
  ...status,
  favourites_count: Math.max(0, status.favourites_count + delta),
});

export const withOptimisticFavourite = (status: Status, favourited: boolean): Status => {
  const delta = favourited ? 1 : -1;
  const flagged = withFavourited(status, favourited);
  return flagged.reblog === null
    ? withFavouritesCountDelta(flagged, delta)
    : { ...flagged, reblog: withFavouritesCountDelta(flagged.reblog, delta) };
};

export const runExclusive = async (
  inFlight: Set<string>,
  postId: string,
  task: () => Promise<void>,
): Promise<void> => {
  if (inFlight.has(postId)) return;
  inFlight.add(postId);
  try {
    await task();
  } finally {
    inFlight.delete(postId);
  }
};

export const runOptimisticFavourite = async ({
  postId,
  favourited,
  request,
  reverseRequest = request,
  updateTimelineItem,
  updateThreadPost,
  toggle = createLatestToggle(),
}: Readonly<{
  postId: string;
  favourited: boolean;
  request: (postId: string) => Promise<Status>;
  reverseRequest?: (postId: string) => Promise<Status>;
  updateTimelineItem: StatusUpdater;
  updateThreadPost?: StatusUpdater;
  toggle?: LatestToggle<Status>;
}>): Promise<ToggleOutcome> => {
  let beforeTimeline: Status | undefined;
  let beforeThread: Status | undefined;
  const withValue = (status: Status, value: boolean): Status =>
    displayStatus(status).favourited === value ? status : withOptimisticFavourite(status, value);
  const apply = (value: boolean) => {
    updateTimelineItem(postId, (status) => {
      beforeTimeline ??= status;
      return withValue(status, value);
    });
    updateThreadPost?.(postId, (status) => {
      beforeThread ??= status;
      return withValue(status, value);
    });
  };
  return toggle(postId, favourited, {
    apply,
    revert: (confirmed) => {
      if (confirmed === favourited) return apply(confirmed);
      const timelineBefore = beforeTimeline;
      if (timelineBefore !== undefined) {
        updateTimelineItem(postId, (status) => withFavouriteOf(status, timelineBefore));
      }
      const threadBefore = beforeThread;
      if (threadBefore !== undefined) {
        updateThreadPost?.(postId, (status) => withFavouriteOf(status, threadBefore));
      }
    },
    send: (value) => (value === favourited ? request : reverseRequest)(postId),
    commit: (updated) => {
      updateTimelineItem(postId, (status) => withFavouriteOf(status, updated));
      updateThreadPost?.(postId, (status) => withFavouriteOf(status, updated));
    },
  });
};
