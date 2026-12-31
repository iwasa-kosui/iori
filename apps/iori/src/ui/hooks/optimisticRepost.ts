import type { Status } from '../../adaptor/mastodon/entities.ts';
import { displayStatus, withReblogged, withRepostOf } from '../api/status.ts';
import { createLatestToggle, type LatestToggle, type ToggleOutcome } from './latestToggle.ts';

type StatusUpdater = (
  postId: string,
  updater: (status: Status) => Status,
) => void;

const withRebloggedCountDelta = (status: Status, delta: number): Status => ({
  ...status,
  reblogs_count: Math.max(0, status.reblogs_count + delta),
});

export const withOptimisticRepost = (status: Status, reposted: boolean): Status => {
  if (displayStatus(status).reblogged === reposted) return status;
  const delta = reposted ? 1 : -1;
  const flagged = withReblogged(status, reposted);
  return flagged.reblog === null
    ? withRebloggedCountDelta(flagged, delta)
    : { ...flagged, reblog: withRebloggedCountDelta(flagged.reblog, delta) };
};

export const runOptimisticRepost = async ({
  postId,
  reposted,
  reblog,
  unreblog,
  updateTimelineItem,
  updateThreadPost,
  refreshTimeline,
  onRepostUndone,
  toggle = createLatestToggle(),
}: Readonly<{
  postId: string;
  reposted: boolean;
  reblog: (postId: string) => Promise<Status>;
  unreblog: (postId: string) => Promise<Status>;
  updateTimelineItem?: StatusUpdater;
  updateThreadPost?: StatusUpdater;
  refreshTimeline: () => Promise<void>;
  onRepostUndone?: (original: Status) => void;
  toggle?: LatestToggle<Status>;
}>): Promise<ToggleOutcome> => {
  let beforeTimeline: Status | undefined;
  let beforeThread: Status | undefined;
  const apply = (value: boolean) => {
    updateTimelineItem?.(postId, (status) => {
      beforeTimeline ??= status;
      return withOptimisticRepost(status, value);
    });
    updateThreadPost?.(postId, (status) => {
      beforeThread ??= status;
      return withOptimisticRepost(status, value);
    });
  };
  return toggle(postId, reposted, {
    apply,
    revert: (confirmed) => {
      if (confirmed === reposted) return apply(confirmed);
      const timelineBefore = beforeTimeline;
      if (timelineBefore !== undefined) {
        updateTimelineItem?.(postId, (status) => withRepostOf(status, timelineBefore));
      }
      const threadBefore = beforeThread;
      if (threadBefore !== undefined) {
        updateThreadPost?.(postId, (status) => withRepostOf(status, threadBefore));
      }
    },
    send: (value) => (value ? reblog : unreblog)(postId),
    commit: async (result, value) => {
      await refreshTimeline();
      // リポストの応答は自分のリポストで、取り消しの応答は元の投稿
      const original = value ? result.reblog : result;
      const applyResult = (status: Status) =>
        original === null ? withReblogged(status, value) : withRepostOf(status, original);
      updateTimelineItem?.(postId, applyResult);
      updateThreadPost?.(postId, applyResult);
      if (!value) onRepostUndone?.(result);
    },
  });
};
