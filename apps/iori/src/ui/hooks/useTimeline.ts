import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { Account, CredentialAccount, Status } from '../../adaptor/mastodon/entities.ts';
import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  fetchBlueskyHomeTimeline,
  fetchFollowers,
  fetchFollowing,
  fetchHomeTimeline,
  fetchVerifyCredentials,
  HOME_TIMELINE_PAGE_LIMIT,
  isUnauthorizedError,
} from '../api/mastodonClient.ts';
import { writeMeCache } from '../api/pageCache.ts';
import { showToast } from '../components/toast.ts';
import { postChangeLog } from '../router/postChanges.ts';
import { MAX_ITEMS, savedKind } from '../router/screenStore.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { clearViewerData } from '../router/viewerData.ts';
import { currentGeneration, isStaleGeneration, startGeneration } from './generation.ts';
import {
  type BlueskyCursor,
  type BlueskySource,
  blueskySourceOf,
  homeFeedCursor,
  pagingAfterLoadMore,
  settleLoadMore,
} from './homeFeed.ts';
import {
  fetchNewerBluesky,
  fetchNewerStatuses,
  mapRefresh,
  pagingAfterRefresh,
  withLatestBluesky,
  withNewer,
} from './homeFeedRefresh.ts';
import { type HomeSnapshot, trimPagingForReturn } from './homeSnapshot.ts';
import { canStartLoadMore, isCurrentCursor } from './loadMoreGuard.ts';
import { PostChange } from './postChange.ts';
import { prependUniqueById } from './prependUnique.ts';
import type { RefreshResult } from './pullGesture.ts';
import {
  initialTimelineState,
  readTimelineCache,
  stateAfterFirstPage,
  stateAfterFirstPageFailure,
  writeTimelineCache,
} from './timelineCache.ts';
import { planFirstPageFailure, stateAfterFetchFailure } from './timelineFailure.ts';

const ACCOUNT_LIST_LIMIT = 80;

export type TimelineData = Readonly<{
  me: CredentialAccount;
  statuses: readonly Status[];
  followers: readonly Account[];
  following: readonly Account[];
  nextMaxId: string | undefined;
  bluesky: BlueskySource;
}>;

export type TimelineState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'success'; data: TimelineData };

export type UseTimelineReturn = Readonly<{
  state: TimelineState;
  loadMore: (maxId: string) => Promise<void>;
  /** 最新側を取得する。 */
  reload: () => Promise<RefreshResult>;
  refresh: () => Promise<RefreshResult>;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  isFirstPageSettled: boolean;
  blueskyLoadFailed: boolean;
  prependPost: (status: Status) => void;
  updateMe: (me: CredentialAccount) => void;
}>;

const cursorOf = ({ nextMaxId, bluesky }: TimelineData): string | undefined =>
  homeFeedCursor(nextMaxId, bluesky.cursor);

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

const initialStateOf = (snapshot: HomeSnapshot | undefined): TimelineState =>
  snapshot === undefined
    ? initialTimelineState(readTimelineCache())
    : initialTimelineState({ me: snapshot.me, ...snapshot.paging });

const timelineKind = savedKind<TimelineState>({
  maxItems: MAX_ITEMS,
  countOf: (state) => state.status === 'success' ? state.data.statuses.length + state.data.bluesky.items.length : 0,
  toSaved: (state) => state.status === 'success' ? state : undefined,
  withPostChange: (state, change) => {
    if (state.status !== 'success') return state;
    const { data } = state;
    const statuses = PostChange.applyToStatuses(data.statuses, change, data.me.id);
    const items = PostChange.applyToBlueskyItems(data.bluesky.items, change);
    return statuses === data.statuses && items === data.bluesky.items
      ? state
      : { status: 'success', data: { ...data, statuses, bluesky: { ...data.bluesky, items } } };
  },
});

const trimmedState = (state: TimelineState, anchorKey: string | undefined): TimelineState =>
  state.status === 'success'
    ? { status: 'success', data: { ...state.data, ...trimPagingForReturn(state.data, anchorKey) } }
    : state;

export const useTimeline = (
  readSnapshot: () => HomeSnapshot | undefined,
  readAnchorKey: () => string | undefined,
): UseTimelineReturn => {
  const [state, setState] = useScreenState<TimelineState>(
    'home:timeline',
    () => initialStateOf(readSnapshot()),
    timelineKind,
    (current) => trimmedState(current, readAnchorKey()),
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isFirstPageSettled, setIsFirstPageSettled] = useState(false);
  const [blueskyLoadFailed, setBlueskyLoadFailed] = useState(false);
  const isLoadingMoreRef = useRef(false);
  const isReloadingRef = useRef(state.status === 'success');
  const nextMaxIdRef = useRef<string | undefined>(state.status === 'success' ? state.data.nextMaxId : undefined);
  const blueskyCursorRef = useRef<BlueskyCursor | undefined>(
    state.status === 'success' ? state.data.bluesky.cursor : undefined,
  );
  const generationRef = useRef(0);
  const { isShown } = useScreenNavigation();

  const loadAccountLists = useCallback(async (accountId: string, generation: number) => {
    try {
      const [followers, following] = await Promise.all([
        fetchFollowers(accountId, { limit: ACCOUNT_LIST_LIMIT }),
        fetchFollowing(accountId, { limit: ACCOUNT_LIST_LIMIT }),
      ]);
      if (isStaleGeneration(generationRef, generation)) return;
      setState((prev) => {
        if (prev.status !== 'success') return prev;
        return {
          status: 'success',
          data: { ...prev.data, followers: followers.items, following: following.items },
        };
      });
    } catch (error) {
      console.error('Failed to load followers and following:', error);
    }
  }, []);

  /** 手元にタイムラインがあるときは、読んでいる位置を保つために新着分だけを先頭に足す。 */
  const loadNewer = useCallback(
    async (generation: number, current: TimelineData): Promise<number | undefined> => {
      const startedAt = Date.now();
      const fetchedBluesky: IoriBlueskyTimelineItemBody[] = [];
      const [[statusesResult, blueskyResult], me] = await Promise.all([
        Promise.allSettled([
          fetchNewerStatuses(fetchHomeTimeline, current.statuses, HOME_TIMELINE_PAGE_LIMIT),
          fetchNewerBluesky(async (cursor) => {
            const page = await fetchBlueskyHomeTimeline(cursor);
            fetchedBluesky.push(...page.items);
            return page;
          }, current.bluesky.items),
        ]),
        fetchVerifyCredentials(),
      ]);
      // 離れた後に足すと、戻ったときに新着を知らせられない。戻ると取得し直す
      if (isStaleGeneration(generationRef, generation) || !isShown()) return undefined;
      if (statusesResult.status === 'rejected') throw statusesResult.reason;
      setBlueskyLoadFailed(blueskyResult.status === 'rejected');
      const replayOnBluesky = (items: readonly IoriBlueskyTimelineItemBody[]) =>
        postChangeLog.replayOnBlueskyItems(items, startedAt);
      const latestBluesky = replayOnBluesky(fetchedBluesky);
      const statusesRefresh = mapRefresh(
        statusesResult.value,
        (items) => postChangeLog.replayOnStatuses(items, startedAt, me.id),
      );
      const blueskyRefresh = blueskyResult.status === 'fulfilled'
        ? mapRefresh(blueskyResult.value, replayOnBluesky)
        : undefined;
      const rendered: TimelineState = stateRef.current ?? { status: 'loading' };
      const { paging, newCount } = pagingAfterRefresh(
        rendered.status === 'success' ? rendered.data : current,
        statusesRefresh,
        blueskyRefresh,
      );
      isReloadingRef.current = false;
      nextMaxIdRef.current = paging.nextMaxId;
      blueskyCursorRef.current = paging.bluesky.cursor;
      writeMeCache(me);
      setState((prev) => {
        const data = prev.status === 'success' ? prev.data : current;
        const base = { ...data, bluesky: withLatestBluesky(data.bluesky, latestBluesky) };
        return { status: 'success', data: { ...base, me, ...withNewer(base, statusesRefresh, blueskyRefresh) } };
      });
      setIsRefreshing(false);
      setIsFirstPageSettled(true);
      void loadAccountLists(me.id, generation);
      return newCount;
    },
    [loadAccountLists],
  );

  const loadFirstPage = useCallback(
    async (isManualRefresh: boolean): Promise<RefreshResult> => {
      const generation = startGeneration(generationRef);
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
      isReloadingRef.current = true;
      if (isManualRefresh) setIsRefreshing(true);
      try {
        const current: TimelineState = stateRef.current ?? { status: 'loading' };
        if (
          current.status === 'success' && (current.data.statuses.length > 0 || current.data.bluesky.items.length > 0)
        ) {
          return await loadNewer(generation, current.data);
        }
        const startedAt = Date.now();
        const [[homeResult, blueskyResult], me] = await Promise.all([
          Promise.allSettled([fetchHomeTimeline(), fetchBlueskyHomeTimeline()]),
          fetchVerifyCredentials(),
        ]);
        if (isStaleGeneration(generationRef, generation)) return;
        if (homeResult.status === 'rejected') throw homeResult.reason;
        setBlueskyLoadFailed(blueskyResult.status === 'rejected');
        const page = homeResult.value;
        const blueskyPage = blueskyResult.status === 'fulfilled' ? blueskyResult.value : undefined;
        const bluesky = blueskySourceOf(blueskyPage);
        isReloadingRef.current = false;
        nextMaxIdRef.current = page.nextMaxId;
        blueskyCursorRef.current = bluesky.cursor;
        writeTimelineCache(page, me, blueskyPage);
        const statuses = postChangeLog.replayOnStatuses(page.items, startedAt, me.id);
        const items = postChangeLog.replayOnBlueskyItems(bluesky.items, startedAt);
        setState((prev) => stateAfterFirstPage(prev, me, statuses, page.nextMaxId, { ...bluesky, items }));
        setIsRefreshing(false);
        setIsFirstPageSettled(true);
        void loadAccountLists(me.id, generation);
        return undefined;
      } catch (error) {
        if (isStaleGeneration(generationRef, generation)) return undefined;
        isReloadingRef.current = false;
        setIsRefreshing(false);
        setIsFirstPageSettled(true);
        const isUnauthorized = isUnauthorizedError(error);
        if (isUnauthorized) {
          clearViewerData();
        }
        console.error('Failed to load the timeline:', error);
        const { keepsTimeline, notice } = planFirstPageFailure(
          stateRef.current ?? { status: 'loading' },
          isManualRefresh,
          error,
        );
        if (!keepsTimeline) {
          nextMaxIdRef.current = undefined;
          blueskyCursorRef.current = undefined;
        }
        setState((prev) => stateAfterFirstPageFailure(prev, keepsTimeline, isUnauthorized, errorMessage(error)));
        if (notice !== undefined && isShown()) showToast(notice, 'error');
        return 'failed';
      }
    },
    [loadAccountLists, loadNewer],
  );

  const reload = useCallback(() => loadFirstPage(false), [loadFirstPage]);

  const refresh = useCallback(() => loadFirstPage(true), [loadFirstPage]);

  const loadMore = useCallback(async (cursor: string) => {
    if (
      !canStartLoadMore(
        isLoadingMoreRef.current === true,
        isReloadingRef.current === true,
        isCurrentCursor(
          cursor,
          homeFeedCursor(nextMaxIdRef.current ?? undefined, blueskyCursorRef.current ?? undefined),
        ),
      )
    ) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    const generation = currentGeneration(generationRef);
    const maxId = nextMaxIdRef.current ?? undefined;
    const blueskyCursor = blueskyCursorRef.current ?? undefined;
    try {
      const [homeResult, blueskyResult] = await Promise.allSettled([
        maxId === undefined ? undefined : fetchHomeTimeline({ maxId }),
        blueskyCursor === undefined ? undefined : fetchBlueskyHomeTimeline(blueskyCursor),
      ]);
      if (isStaleGeneration(generationRef, generation)) return;
      const outcome = settleLoadMore({ maxId, blueskyCursor }, { home: homeResult, bluesky: blueskyResult });
      if (outcome.kind === 'homeFailed') {
        setState((prev) => stateAfterFetchFailure(prev, true, errorMessage(outcome.reason)));
        return;
      }
      const { advance } = outcome;
      nextMaxIdRef.current = advance.nextMaxId;
      blueskyCursorRef.current = advance.blueskyCursor;
      setState((prev) => {
        // 画面を離れるときに切り詰めた一覧は、続きの位置が変わっている
        if (prev.status !== 'success' || !isCurrentCursor(cursor, cursorOf(prev.data))) return prev;
        return { status: 'success', data: { ...prev.data, ...pagingAfterLoadMore(prev.data, advance) } };
      });
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      setState((prev) => stateAfterFetchFailure(prev, true, errorMessage(error)));
    } finally {
      if (!isStaleGeneration(generationRef, generation)) {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, []);

  const prependPost = useCallback((status: Status) => {
    setState((prev) => {
      if (prev.status !== 'success') return prev;
      return {
        status: 'success',
        data: { ...prev.data, statuses: prependUniqueById(prev.data.statuses, status) },
      };
    });
  }, []);

  const updateMe = useCallback((me: CredentialAccount) => {
    setState((prev) => prev.status === 'success' ? { status: 'success', data: { ...prev.data, me } } : prev);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return {
    state,
    loadMore,
    reload,
    refresh,
    isRefreshing,
    isLoadingMore,
    isFirstPageSettled,
    blueskyLoadFailed,
    prependPost,
    updateMe,
  } as const;
};
