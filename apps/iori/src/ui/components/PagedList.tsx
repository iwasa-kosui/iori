import type { PagedListPage, PagedListState } from '../hooks/pagedListState.ts';
import { usePagedList } from '../hooks/usePagedList.ts';
import { secondaryButtonClass } from './styles.ts';

const mutedTextClass = 'py-8 text-center text-sm text-muted';

type BodyProps<T> = Readonly<{
  state: PagedListState<T>;
  emptyMessage: string;
  renderItem: (item: T) => unknown;
  onRetryFirst: () => void;
  onRetryMore: (cursor: string) => void;
}>;

export const PagedListBody = <T,>({ state, emptyMessage, renderItem, onRetryFirst, onRetryMore }: BodyProps<T>) => {
  if (state.kind === 'loading') return <p class={mutedTextClass}>読み込んでいます</p>;
  if (state.kind === 'error') {
    return (
      <div class='space-y-3 text-center'>
        <p class={mutedTextClass}>{state.message}</p>
        <button type='button' class={secondaryButtonClass} onClick={onRetryFirst}>もう一度読み込む</button>
      </div>
    );
  }
  if (state.items.length === 0 && state.cursor === undefined) {
    return <p class={mutedTextClass}>{emptyMessage}</p>;
  }
  const retryCursor = state.loadMoreFailed === null ? undefined : state.cursor;
  return (
    <>
      <div>{state.items.map(renderItem)}</div>
      {state.items.length === 0 && retryCursor === undefined && <p class={mutedTextClass}>読み込んでいます</p>}
      {retryCursor !== undefined && (
        <div class='space-y-3 py-4 text-center'>
          <p class='text-sm text-muted'>{state.loadMoreFailed}</p>
          <button type='button' class={secondaryButtonClass} onClick={() => onRetryMore(retryCursor)}>
            もう一度読み込む
          </button>
        </div>
      )}
    </>
  );
};

type Props<T> = Readonly<{
  load: (cursor?: string) => Promise<PagedListPage<T>>;
  keyOf: (item: T) => string;
  failureMessage: (error: unknown, kind: 'first' | 'more') => string;
  emptyMessage: string;
  renderItem: (item: T) => unknown;
}>;

export const PagedList = <T,>({ load, keyOf, failureMessage, emptyMessage, renderItem }: Props<T>) => {
  const { state, loadFirstPage, loadMore } = usePagedList({ load, keyOf, failureMessage });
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
