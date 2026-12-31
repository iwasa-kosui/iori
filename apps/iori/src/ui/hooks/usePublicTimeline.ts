import { useCallback, useRef } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { fetchPublicTimeline, type PublicTimelineScope } from '../api/mastodonClient.ts';
import { postChangeLog } from '../router/postChanges.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { RefreshedList } from './refreshedList.ts';
import { savedStatusesKind } from './savedLists.ts';
import { isAtTop, useShowAtTop } from './scrollTop.ts';
import { useInfiniteScroll } from './useInfiniteScroll.ts';

export type UsePublicTimelineReturn = Readonly<{
  items: readonly Status[];
  newItems: readonly Status[];
  isRestored: boolean;
  loadFirstPage: () => Promise<void>;
}>;

const NO_STATUSES: readonly Status[] = [];
const statusKey = (status: Status): string => status.id;

/** isShown が false の間は画面が短く、末尾にいると判定されるので、続きを読み込まない */
export const usePublicTimeline = (scope: PublicTimelineScope, isShown: boolean): UsePublicTimelineReturn => {
  const [list, setList, isRestored] = useScreenState(`public:${scope}`, () => null, savedStatusesKind);
  const loadingCursorRef = useRef<string | undefined>(undefined);

  const loadFirstPage = useCallback(async () => {
    const startedAt = Date.now();
    const page = await fetchPublicTimeline(scope);
    const latest = { items: postChangeLog.replayOnStatuses(page.items, startedAt), cursor: page.nextMaxId };
    setList((prev) =>
      prev === null ? RefreshedList.of(latest) : RefreshedList.refresh(prev, latest, statusKey, isAtTop())
    );
  }, [scope]);

  const loadMore = useCallback(async (maxId: string) => {
    if (loadingCursorRef.current === maxId) return;
    loadingCursorRef.current = maxId;
    try {
      const page = await fetchPublicTimeline(scope, { maxId });
      setList((prev) =>
        prev === null
          ? prev
          : RefreshedList.append(prev, { items: page.items, cursor: page.nextMaxId }, maxId, statusKey)
      );
    } catch (loadError) {
      console.error('Failed to load more public timeline posts:', loadError);
    } finally {
      if (loadingCursorRef.current === maxId) loadingCursorRef.current = undefined;
    }
  }, [scope]);

  useInfiniteScroll({ nextCursor: list?.cursor, onLoadMore: loadMore, isFirstPageSettled: isShown });
  useShowAtTop(
    list?.held !== undefined,
    useCallback(() => setList((prev) => prev === null ? prev : RefreshedList.showHeld(prev, statusKey)), []),
  );

  return {
    items: list?.items ?? NO_STATUSES,
    newItems: list === null ? NO_STATUSES : RefreshedList.newItems(list, statusKey),
    isRestored,
    loadFirstPage,
  };
};
