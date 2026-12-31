import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { fetchBlueskyBookmarks } from '../api/blueskyBookmarkClient.ts';
import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { postChangeLog } from '../router/postChanges.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { appendUniqueBy } from './appendUnique.ts';
import { nextSearchCursor } from './blueskySearchPages.ts';
import { currentGeneration, type GenerationRef, isStaleGeneration, startGeneration } from './generation.ts';
import { canStartPageLoadMore } from './loadMoreGuard.ts';
import { PostChange } from './postChange.ts';
import { RefreshedList } from './refreshedList.ts';
import { blueskyItemKey, savedReadyListKind } from './savedLists.ts';
import { isAtTop, useShowAtTop } from './scrollTop.ts';
import { useInfiniteScroll } from './useInfiniteScroll.ts';

type Item = IoriBlueskyTimelineItemBody;

export type BlueskyBookmarksListState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; error: unknown }>
  | (
    & Readonly<{
      kind: 'ready';
      isLoadingMore: boolean;
      loadMoreFailure: Readonly<{ error: unknown }> | undefined;
    }>
    & RefreshedList<Item>
  );

const savedBookmarksKind = savedReadyListKind<
  Item,
  Extract<BlueskyBookmarksListState, { kind: 'ready' }>,
  BlueskyBookmarksListState
>((ready) => ({ ...ready, isLoadingMore: false, loadMoreFailure: undefined }), PostChange.applyToBlueskyItems);

export type UseBlueskyBookmarksListReturn = Readonly<{
  state: BlueskyBookmarksListState;
  reload: () => void;
  retryLoadMore: () => void;
}>;

export const useBlueskyBookmarksList = (): UseBlueskyBookmarksListReturn => {
  const [state, setState, isRestored] = useScreenState<BlueskyBookmarksListState>(
    'bookmarks:bluesky',
    () => ({ kind: 'loading' }),
    savedBookmarksKind,
  );
  const [seq, setSeq] = useState(0);
  const generationRef: GenerationRef = useRef<number | null>(null);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const generation = startGeneration(generationRef);
    const startedAt = Date.now();
    const keepsShown = isRestored && seq === 0;
    isLoadingMoreRef.current = false;
    if (!keepsShown) setState({ kind: 'loading' });
    fetchBlueskyBookmarks().then(
      (page) => {
        if (isStaleGeneration(generationRef, generation)) return;
        const latest = {
          items: postChangeLog.replayOnBlueskyItems(page.items, startedAt),
          cursor: nextSearchCursor(undefined, page.cursor, page.items.length),
        };
        setState((prev) => ({
          kind: 'ready',
          isLoadingMore: false,
          loadMoreFailure: undefined,
          ...(prev.kind === 'ready'
            ? RefreshedList.refresh(prev, latest, blueskyItemKey, isAtTop())
            : RefreshedList.of(latest)),
        }));
      },
      (error: unknown) => {
        if (isStaleGeneration(generationRef, generation)) return;
        if (isUnauthorizedError(error)) {
          leaveForSignIn();
          return;
        }
        if (keepsShown) console.error('Failed to refresh the Bluesky bookmarks:', error);
        else setState({ kind: 'error', error });
      },
    );
  }, [seq]);

  const isFirstPageSettled = state.kind === 'ready';

  const loadMore = useCallback(async (cursor: string) => {
    if (!canStartPageLoadMore(isLoadingMoreRef.current === true, isFirstPageSettled)) return;
    const generation = currentGeneration(generationRef);
    isLoadingMoreRef.current = true;
    setState((prev) => prev.kind === 'ready' ? { ...prev, isLoadingMore: true } : prev);
    try {
      const page = await fetchBlueskyBookmarks(cursor);
      if (isStaleGeneration(generationRef, generation)) return;
      setState((prev) =>
        prev.kind === 'ready'
          ? {
            kind: 'ready',
            items: appendUniqueBy(prev.items, page.items, blueskyItemKey),
            cursor: nextSearchCursor(cursor, page.cursor, page.items.length),
            held: prev.held,
            isLoadingMore: false,
            loadMoreFailure: undefined,
          }
          : prev
      );
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      console.error('Failed to load more Bluesky bookmarks:', error);
      setState((prev) => prev.kind === 'ready' ? { ...prev, isLoadingMore: false, loadMoreFailure: { error } } : prev);
    } finally {
      if (!isStaleGeneration(generationRef, generation)) isLoadingMoreRef.current = false;
    }
  }, [isFirstPageSettled]);

  useInfiniteScroll({
    nextCursor: state.kind === 'ready' && state.loadMoreFailure === undefined ? state.cursor : undefined,
    onLoadMore: loadMore,
    isFirstPageSettled,
  });

  const reload = useCallback(() => setSeq((prev) => prev + 1), []);

  const retryLoadMore = useCallback(() => {
    if (state.kind === 'ready' && state.cursor !== undefined) void loadMore(state.cursor);
  }, [state, loadMore]);

  useShowAtTop(
    state.kind === 'ready' && state.held !== undefined,
    useCallback(
      () =>
        setState((prev) => prev.kind === 'ready' ? { ...prev, ...RefreshedList.showHeld(prev, blueskyItemKey) } : prev),
      [],
    ),
  );

  return { state, reload, retryLoadMore };
};
