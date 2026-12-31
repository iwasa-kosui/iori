import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { savedKind } from '../router/screenStore.ts';
import { PostChange } from './postChange.ts';
import { RefreshedList } from './refreshedList.ts';

export const savedStatusesKind = savedKind<RefreshedList<Status> | null>({
  countOf: (list) => list?.items.length ?? 0,
  toSaved: (list) => list ?? undefined,
  withPostChange: (list, change) =>
    list === null
      ? null
      : RefreshedList.mapItems(list, (statuses) => PostChange.applyToStatuses(statuses, change)),
});

type ReadyList<T> = Readonly<{ kind: 'ready' }> & RefreshedList<T>;

export const savedReadyListKind = <T, R extends ReadyList<T>, S extends R | Readonly<{ kind: string }>>(
  resting: (ready: R) => S,
  changePosts?: (items: readonly T[], change: PostChange) => readonly T[],
) => {
  const readyOf = (state: S): R | undefined => state.kind === 'ready' ? state as R : undefined;
  return savedKind<S>({
    countOf: (state) => readyOf(state)?.items.length ?? 0,
    toSaved: (state) => {
      const ready = readyOf(state);
      return ready === undefined ? undefined : resting(ready);
    },
    withPostChange: (state, change) => {
      const ready = readyOf(state);
      if (ready === undefined || changePosts === undefined) return state;
      const list = RefreshedList.mapItems<T>(ready, (items) => changePosts(items, change));
      return list === ready ? state : { ...state, ...list };
    },
  });
};

export const blueskyItemKey = (item: IoriBlueskyTimelineItemBody): string => item.feedItemId;
