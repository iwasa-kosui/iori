import { useCallback, useEffect, useRef } from 'hono/jsx';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { isStaleGeneration, startGeneration } from '../hooks/generation.ts';
import { PostChange } from '../hooks/postChange.ts';
import { RefreshedList } from '../hooks/refreshedList.ts';
import { blueskyItemKey, savedReadyListKind } from '../hooks/savedLists.ts';
import { scrollToTop, useIsAtTop, useShowAtTop } from '../hooks/scrollTop.ts';
import { useBlueskyQuoteDialog } from '../hooks/useBlueskyQuoteDialog.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { postChangeLog } from '../router/postChanges.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { blueskyItemActionProps, type BlueskyPostActions } from './blueskyPostActions.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from './BlueskyReplyModal.tsx';
import { BlueskyTimelineItemView } from './BlueskyTimelineItemView.tsx';
import { NewItemsPill } from './NewItemsPill.tsx';
import { EmptyText, LoadFailure, Loading } from './Notice.tsx';
import { secondaryButtonClass } from './styles.ts';

type PostListState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; message: string }>
  | (Readonly<{ kind: 'ready'; loadMoreFailed: string | null }> & RefreshedList<IoriBlueskyTimelineItemBody>);

type ReadyPostList = Extract<PostListState, { kind: 'ready' }>;

const savedPostListKind = savedReadyListKind<IoriBlueskyTimelineItemBody, ReadyPostList, PostListState>(
  (ready) => ({ ...ready, loadMoreFailed: null }),
  PostChange.applyToBlueskyItems,
);

export type BlueskyPostListPage = Readonly<{
  items: readonly IoriBlueskyTimelineItemBody[];
  cursor: string | null;
}>;

type Props = Readonly<{
  /** 残す一覧の名前。表示中に変えるときは key も変える */
  saveAs?: string;
  load: (cursor?: string) => Promise<BlueskyPostListPage>;
  emptyMessage: string;
  failureMessage: (error: unknown, kind: 'first' | 'more') => string;
}>;

export const BlueskyPostList = ({ saveAs, load, emptyMessage, failureMessage }: Props) => {
  const [state, setState, isRestored] = useScreenState<PostListState>(
    saveAs,
    () => ({ kind: 'loading' }),
    savedPostListKind,
  );
  const generationRef = useRef<number | null>(null);
  const loadingCursorRef = useRef<string | undefined>(undefined);
  const isAtTop = useIsAtTop();

  const { actions: uriActions, replyDialog } = useBlueskyUriActions();
  const quoteDialog = useBlueskyQuoteDialog();
  const actions: BlueskyPostActions = { ...uriActions, onQuote: quoteDialog.open };

  const loadFirstPage = useCallback(async (keepsShown: boolean) => {
    const generation = startGeneration(generationRef);
    const startedAt = Date.now();
    loadingCursorRef.current = undefined;
    if (!keepsShown) setState({ kind: 'loading' });
    try {
      const page = await load();
      if (isStaleGeneration(generationRef, generation)) return;
      const latest = {
        items: postChangeLog.replayOnBlueskyItems(page.items, startedAt),
        cursor: page.items.length === 0 ? undefined : page.cursor ?? undefined,
      };
      setState((prev) => ({
        kind: 'ready',
        loadMoreFailed: null,
        ...(prev.kind === 'ready'
          ? RefreshedList.refresh(prev, latest, blueskyItemKey, isAtTop())
          : RefreshedList.of(latest)),
      }));
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      console.error('Failed to load Bluesky posts:', error);
      if (!keepsShown) setState({ kind: 'error', message: failureMessage(error, 'first') });
    }
  }, [load, failureMessage]);

  useEffect(() => {
    void loadFirstPage(isRestored);
  }, [loadFirstPage]);

  const loadMore = useCallback(async (cursor: string) => {
    if (loadingCursorRef.current === cursor) return;
    loadingCursorRef.current = cursor;
    const generation = generationRef.current ?? 0;
    try {
      const page = await load(cursor);
      if (isStaleGeneration(generationRef, generation)) return;
      const next = { items: page.items, cursor: page.cursor ?? undefined };
      setState((prev) =>
        prev.kind === 'ready'
          ? { ...prev, ...RefreshedList.append(prev, next, cursor, blueskyItemKey), loadMoreFailed: null }
          : prev
      );
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      console.error('Failed to load more Bluesky posts:', error);
      const message = failureMessage(error, 'more');
      setState((prev) => prev.kind === 'ready' ? { ...prev, loadMoreFailed: message } : prev);
    } finally {
      if (loadingCursorRef.current === cursor) loadingCursorRef.current = undefined;
    }
  }, [load, failureMessage]);

  useShowAtTop(
    state.kind === 'ready' && state.held !== undefined,
    useCallback(
      () =>
        setState((prev) => prev.kind === 'ready' ? { ...prev, ...RefreshedList.showHeld(prev, blueskyItemKey) } : prev),
      [],
    ),
  );

  useInfiniteScroll({
    nextCursor: state.kind === 'ready' && state.loadMoreFailed === null ? state.cursor : undefined,
    onLoadMore: loadMore,
    isFirstPageSettled: state.kind !== 'loading',
  });

  if (state.kind === 'loading') return <Loading />;
  if (state.kind === 'error') return <LoadFailure message={state.message} onRetry={() => void loadFirstPage(false)} />;
  if (state.items.length === 0) return <EmptyText>{emptyMessage}</EmptyText>;
  const retryCursor = state.loadMoreFailed === null ? undefined : state.cursor;
  const newItems = RefreshedList.newItems(state, blueskyItemKey);
  return (
    <>
      <NewItemsPill
        count={newItems.length}
        unit='投稿'
        authors={newItems.map((item) => ({ id: item.feedItemId, avatar: item.authorAvatar }))}
        onShow={scrollToTop}
      />
      <div>
        {state.items.map((item) => (
          <BlueskyTimelineItemView key={item.feedItemId} item={item} {...blueskyItemActionProps(actions)} />
        ))}
      </div>
      {retryCursor !== undefined && (
        <div class='space-y-3 py-4 text-center'>
          <p class='text-sm text-danger'>{state.loadMoreFailed}</p>
          <button type='button' class={secondaryButtonClass} onClick={() => void loadMore(retryCursor)}>
            もう一度読み込む
          </button>
        </div>
      )}
      <BlueskyReplyModal dialog={replyDialog} />
      <BlueskyQuoteModal dialog={quoteDialog} />
    </>
  );
};
