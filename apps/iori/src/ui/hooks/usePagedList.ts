import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { postChangeLog } from '../router/postChanges.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { isStaleGeneration, startGeneration } from './generation.ts';
import {
  appendPageTo,
  firstPageOf,
  type PagedListPage,
  type PagedListReady,
  type PagedListState,
  refreshFirstPageOf,
} from './pagedListState.ts';
import type { PostChange } from './postChange.ts';
import { RefreshedList } from './refreshedList.ts';
import { savedReadyListKind } from './savedLists.ts';
import { useIsAtTop, useShowAtTop } from './scrollTop.ts';
import { useInfiniteScroll } from './useInfiniteScroll.ts';

type Props<T> = Readonly<{
  saveAs?: string | undefined;
  load: (cursor?: string) => Promise<PagedListPage<T>>;
  keyOf: (item: T) => string;
  failureMessage: (error: unknown, kind: 'first' | 'more') => string;
  changeItems?: ((items: readonly T[], change: PostChange) => readonly T[]) | undefined;
}>;

const savedPagedListKind = <T>(changeItems: Props<T>['changeItems']) =>
  savedReadyListKind<T, PagedListReady<T>, PagedListState<T>>(
    (ready) => ({ ...ready, loadMoreFailed: null }),
    changeItems,
  );

export const usePagedList = <T>({ saveAs, load, keyOf, failureMessage, changeItems }: Props<T>) => {
  const [kind] = useState(() => savedPagedListKind(changeItems));
  const [state, setState, isRestored] = useScreenState<PagedListState<T>>(
    saveAs,
    () => ({ kind: 'loading' }),
    kind,
  );
  const generationRef = useRef<number | null>(null);
  const loadingCursorRef = useRef<string | undefined>(undefined);
  const isAtTop = useIsAtTop();

  const loadPage = useCallback(async (cursor?: string): Promise<PagedListPage<T>> => {
    const startedAt = Date.now();
    const page = await load(cursor);
    return changeItems === undefined
      ? page
      : { ...page, items: postChangeLog.replay(page.items, startedAt, changeItems) };
  }, [load, changeItems]);

  const loadFirstPage = useCallback(async (keepsShown = false) => {
    const generation = startGeneration(generationRef);
    loadingCursorRef.current = undefined;
    if (!keepsShown) setState({ kind: 'loading' });
    try {
      const page = await loadPage();
      if (isStaleGeneration(generationRef, generation)) return;
      setState((prev) => prev.kind === 'ready' ? refreshFirstPageOf(prev, page, keyOf, isAtTop()) : firstPageOf(page));
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      console.error('Failed to load the list:', error);
      if (!keepsShown) setState({ kind: 'error', message: failureMessage(error, 'first') });
    }
  }, [loadPage, failureMessage]);

  useEffect(() => {
    void loadFirstPage(isRestored);
  }, [loadFirstPage]);

  const loadMore = useCallback(async (cursor: string) => {
    if (loadingCursorRef.current === cursor) return;
    loadingCursorRef.current = cursor;
    const generation = generationRef.current ?? 0;
    try {
      const page = await loadPage(cursor);
      if (isStaleGeneration(generationRef, generation)) return;
      setState((prev) => prev.kind === 'ready' ? appendPageTo(prev, page, cursor, keyOf) : prev);
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      console.error('Failed to load more of the list:', error);
      const message = failureMessage(error, 'more');
      setState((prev) => prev.kind === 'ready' ? { ...prev, loadMoreFailed: message } : prev);
    } finally {
      if (loadingCursorRef.current === cursor) loadingCursorRef.current = undefined;
    }
  }, [loadPage, keyOf, failureMessage]);

  useInfiniteScroll({
    nextCursor: state.kind === 'ready' && state.loadMoreFailed === null ? state.cursor : undefined,
    onLoadMore: loadMore,
    isFirstPageSettled: state.kind !== 'loading',
  });

  useShowAtTop(
    state.kind === 'ready' && state.held !== undefined,
    useCallback(
      () => setState((prev) => prev.kind === 'ready' ? { ...prev, ...RefreshedList.showHeld(prev, keyOf) } : prev),
      [keyOf],
    ),
  );

  return { state, loadFirstPage, loadMore };
};
