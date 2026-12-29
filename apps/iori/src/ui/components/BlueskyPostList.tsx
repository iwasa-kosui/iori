import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { appendUniqueBy } from '../hooks/appendUnique.ts';
import { isStaleGeneration, startGeneration } from '../hooks/generation.ts';
import type { BlueskyItemsUpdater } from '../hooks/optimisticBlueskyLike.ts';
import { useBlueskyQuoteDialog } from '../hooks/useBlueskyQuoteDialog.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { blueskyItemActionProps, type BlueskyPostActions } from './blueskyPostActions.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from './BlueskyReplyModal.tsx';
import { BlueskyTimelineItemView } from './BlueskyTimelineItemView.tsx';
import { EmptyText, LoadFailure, Loading } from './Notice.tsx';
import { secondaryButtonClass } from './styles.ts';

type PostListState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; message: string }>
  | Readonly<{
    kind: 'ready';
    items: readonly IoriBlueskyTimelineItemBody[];
    cursor: string | undefined;
    loadMoreFailed: string | null;
  }>;

const itemKey = (item: IoriBlueskyTimelineItemBody): string => item.feedItemId;

export type BlueskyPostListPage = Readonly<{
  items: readonly IoriBlueskyTimelineItemBody[];
  cursor: string | null;
}>;

type Props = Readonly<{
  load: (cursor?: string) => Promise<BlueskyPostListPage>;
  emptyMessage: string;
  failureMessage: (error: unknown, kind: 'first' | 'more') => string;
}>;

export const BlueskyPostList = ({ load, emptyMessage, failureMessage }: Props) => {
  const [state, setState] = useState<PostListState>({ kind: 'loading' });
  const generationRef = useRef<number | null>(null);
  const isFetchingMoreRef = useRef(false);

  const updateItems: BlueskyItemsUpdater = useCallback((updater) => {
    setState((prev) => {
      if (prev.kind !== 'ready') return prev;
      const items = updater(prev.items);
      return items === prev.items ? prev : { ...prev, items };
    });
  }, []);
  const { actions: uriActions, replyDialog } = useBlueskyUriActions(updateItems);
  const quoteDialog = useBlueskyQuoteDialog();
  const actions: BlueskyPostActions = { ...uriActions, onQuote: quoteDialog.open };

  const loadFirstPage = useCallback(async () => {
    const generation = startGeneration(generationRef);
    isFetchingMoreRef.current = false;
    setState({ kind: 'loading' });
    try {
      const page = await load();
      if (isStaleGeneration(generationRef, generation)) return;
      setState({
        kind: 'ready',
        items: page.items,
        cursor: page.items.length === 0 ? undefined : page.cursor ?? undefined,
        loadMoreFailed: null,
      });
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      if (isUnauthorizedError(error)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to load Bluesky posts:', error);
      setState({ kind: 'error', message: failureMessage(error, 'first') });
    }
  }, [load, failureMessage]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage]);

  const loadMore = useCallback(async (cursor: string) => {
    if (isFetchingMoreRef.current) return;
    isFetchingMoreRef.current = true;
    const generation = generationRef.current ?? 0;
    try {
      const page = await load(cursor);
      if (isStaleGeneration(generationRef, generation)) return;
      const next = page.items.length === 0 || page.cursor === cursor ? undefined : page.cursor ?? undefined;
      setState((prev) =>
        prev.kind === 'ready'
          ? { ...prev, items: appendUniqueBy(prev.items, page.items, itemKey), cursor: next, loadMoreFailed: null }
          : prev
      );
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      console.error('Failed to load more Bluesky posts:', error);
      const message = failureMessage(error, 'more');
      setState((prev) => prev.kind === 'ready' ? { ...prev, loadMoreFailed: message } : prev);
    } finally {
      isFetchingMoreRef.current = false;
    }
  }, [load, failureMessage]);

  useInfiniteScroll({
    nextCursor: state.kind === 'ready' && state.loadMoreFailed === null ? state.cursor : undefined,
    onLoadMore: loadMore,
    isFirstPageSettled: state.kind !== 'loading',
  });

  if (state.kind === 'loading') return <Loading />;
  if (state.kind === 'error') return <LoadFailure message={state.message} onRetry={loadFirstPage} />;
  if (state.items.length === 0) return <EmptyText>{emptyMessage}</EmptyText>;
  const retryCursor = state.loadMoreFailed === null ? undefined : state.cursor;
  return (
    <>
      <div>
        {state.items.map((item) => (
          <BlueskyTimelineItemView key={item.feedItemId} item={item} {...blueskyItemActionProps(actions, item)} />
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
