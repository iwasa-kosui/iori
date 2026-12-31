import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { PostChange } from '../hooks/postChange.ts';
import { screenStore } from './screenStore.ts';

/** 取得を始める前の操作でも、サーバーが後から処理することがある */
const OVERLAP_MS = 10_000;
const KEEP_MS = 5 * 60_000;

type Recorded = Readonly<{ at: number; change: PostChange }>;

export const createPostChangeLog = (now: () => number = () => Date.now()) => {
  let recorded: readonly Recorded[] = [];
  const since = (startedAt: number): readonly PostChange[] =>
    recorded.filter(({ at }) => at >= startedAt - OVERLAP_MS).map(({ change }) => change);

  return {
    record: (change: PostChange): void => {
      const at = now();
      const kept = recorded.filter((entry) => at - entry.at < KEEP_MS && !PostChange.isUndoneBy(entry.change, change));
      recorded = [...kept, { at, change }];
    },
    replayOnStatuses: (statuses: readonly Status[], startedAt: number, viewerAccountId?: string): readonly Status[] =>
      since(startedAt).reduce(
        (current, change) => PostChange.applyToStatuses(current, change, viewerAccountId),
        statuses,
      ),
    replayOnBlueskyItems: (
      items: readonly IoriBlueskyTimelineItemBody[],
      startedAt: number,
    ): readonly IoriBlueskyTimelineItemBody[] => since(startedAt).reduce(PostChange.applyToBlueskyItems, items),
  } as const;
};

export const postChangeLog = createPostChangeLog();

export const publishPostChange = (change: PostChange): void => {
  postChangeLog.record(change);
  screenStore.changePosts(change);
};
