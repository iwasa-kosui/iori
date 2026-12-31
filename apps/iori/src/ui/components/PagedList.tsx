import type { PagedListPage, PagedListState } from '../hooks/pagedListState.ts';
import type { PostChange } from '../hooks/postChange.ts';
import { usePagedList } from '../hooks/usePagedList.ts';
import { EmptyText, LoadFailure, Loading } from './Notice.tsx';
import { listCardClass, secondaryButtonClass } from './styles.ts';

type BodyProps<T> = Readonly<{
  state: PagedListState<T>;
  emptyMessage: string;
  renderItem: (item: T) => unknown;
  onRetryFirst: () => void;
  onRetryMore: (cursor: string) => void;
}>;

export const PagedListBody = <T,>({ state, emptyMessage, renderItem, onRetryFirst, onRetryMore }: BodyProps<T>) => {
  if (state.kind === 'loading') return <Loading />;
  if (state.kind === 'error') return <LoadFailure message={state.message} onRetry={onRetryFirst} />;
  if (state.items.length === 0 && state.cursor === undefined) return <EmptyText>{emptyMessage}</EmptyText>;
  const retryCursor = state.loadMoreFailed === null ? undefined : state.cursor;
  return (
    <>
      {state.items.length > 0 && <div class={listCardClass}>{state.items.map(renderItem)}</div>}
      {state.items.length === 0 && retryCursor === undefined && <Loading />}
      {retryCursor !== undefined && (
        <div class='space-y-3 py-4 text-center'>
          <p class='text-sm text-danger'>{state.loadMoreFailed}</p>
          <button type='button' class={secondaryButtonClass} onClick={() => onRetryMore(retryCursor)}>
            もう一度読み込む
          </button>
        </div>
      )}
    </>
  );
};

type Props<T> = Readonly<{
  saveAs?: string;
  load: (cursor?: string) => Promise<PagedListPage<T>>;
  keyOf: (item: T) => string;
  failureMessage: (error: unknown, kind: 'first' | 'more') => string;
  /** ほかの画面での操作を、残した一覧に反映する */
  changeItems?: (items: readonly T[], change: PostChange) => readonly T[];
  emptyMessage: string;
  renderItem: (item: T) => unknown;
}>;

export const PagedList = <T,>(
  { saveAs, load, keyOf, failureMessage, changeItems, emptyMessage, renderItem }: Props<T>,
) => {
  const { state, loadFirstPage, loadMore } = usePagedList({ saveAs, load, keyOf, failureMessage, changeItems });
  return (
    <PagedListBody
      state={state}
      emptyMessage={emptyMessage}
      renderItem={renderItem}
      onRetryFirst={() => void loadFirstPage()}
      onRetryMore={(cursor) => void loadMore(cursor)}
    />
  );
};
