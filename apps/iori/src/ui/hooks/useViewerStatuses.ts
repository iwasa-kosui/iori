import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { isUnauthorizedError, type Page } from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { readPageCache, writePageCache } from '../api/pageCache.ts';
import { postChangeLog } from '../router/postChanges.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { canStartPageLoadMore } from './loadMoreGuard.ts';
import { RefreshedList } from './refreshedList.ts';
import { savedStatusesKind } from './savedLists.ts';
import { useIsAtTop, useShowAtTop } from './scrollTop.ts';
import { useInfiniteScroll } from './useInfiniteScroll.ts';

const statusKey = (status: Status): string => status.id;

const readCachedList = (url: string): RefreshedList<Status> | null => {
  const cached = readPageCache<Status>(url);
  return cached === undefined ? null : RefreshedList.of({ items: cached.items, cursor: cached.nextMaxId });
};

export const useViewerStatuses = ({ name, url, fetchPage, failureText }: Readonly<{
  name: string;
  url: string;
  fetchPage: (params?: Readonly<{ maxId?: string }>) => Promise<Page<Status>>;
  failureText: string;
}>) => {
  const [list, setList] = useScreenState(name, () => readCachedList(url), savedStatusesKind);
  const [hadList] = useState(list !== null);
  const [isLoading, setIsLoading] = useState(!hadList);
  const [error, setError] = useState('');
  const [isFirstPageSettled, setIsFirstPageSettled] = useState(false);
  const loadingCursorRef = useRef<string | undefined>(undefined);
  const isAtTop = useIsAtTop();

  useEffect(() => {
    const loadFirstPage = async () => {
      const startedAt = Date.now();
      try {
        const page = await fetchPage();
        writePageCache(url, page);
        const latest = { items: postChangeLog.replayOnStatuses(page.items, startedAt), cursor: page.nextMaxId };
        setList((prev) =>
          prev === null ? RefreshedList.of(latest) : RefreshedList.refresh(prev, latest, statusKey, isAtTop())
        );
      } catch (fetchError) {
        if (isUnauthorizedError(fetchError)) {
          leaveForSignIn();
          return;
        }
        if (hadList) return;
        setError(fetchError instanceof TypeError ? '通信に失敗しました。もう一度お試しください' : failureText);
      } finally {
        setIsLoading(false);
        setIsFirstPageSettled(true);
      }
    };
    if (readIsLoggedIn(document)) void loadFirstPage();
    else leaveForSignIn();
  }, []);

  const loadMore = useCallback(async (maxId: string) => {
    if (!canStartPageLoadMore(loadingCursorRef.current === maxId, isFirstPageSettled)) return;
    loadingCursorRef.current = maxId;
    try {
      const page = await fetchPage({ maxId });
      setList((prev) =>
        prev === null
          ? prev
          : RefreshedList.append(prev, { items: page.items, cursor: page.nextMaxId }, maxId, statusKey)
      );
    } catch (loadError) {
      console.error(`Failed to load more of ${name}:`, loadError);
    } finally {
      if (loadingCursorRef.current === maxId) loadingCursorRef.current = undefined;
    }
  }, [isFirstPageSettled]);

  useInfiniteScroll({ nextCursor: list?.cursor, onLoadMore: loadMore, isFirstPageSettled });
  useShowAtTop(
    list?.held !== undefined,
    useCallback(() => setList((prev) => prev === null ? prev : RefreshedList.showHeld(prev, statusKey)), []),
  );

  const newStatuses = list === null ? [] : RefreshedList.newItems(list, statusKey);

  return { statuses: list?.items, newStatuses, isLoading, error } as const;
};
