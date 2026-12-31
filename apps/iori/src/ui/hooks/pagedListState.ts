import { appendUniqueBy } from './appendUnique.ts';
import { RefreshedList } from './refreshedList.ts';

export type PagedListPage<T> = Readonly<{ items: readonly T[]; cursor: string | null }>;

export type PagedListReady<T> = Readonly<{ kind: 'ready'; loadMoreFailed: string | null }> & RefreshedList<T>;

export type PagedListState<T> =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; message: string }>
  | PagedListReady<T>;

export const firstPageOf = <T>(page: PagedListPage<T>): PagedListReady<T> => ({
  kind: 'ready',
  items: page.items,
  cursor: page.cursor ?? undefined,
  held: undefined,
  loadMoreFailed: null,
});

export const refreshFirstPageOf = <T>(
  prev: PagedListReady<T>,
  page: PagedListPage<T>,
  keyOf: (item: T) => string,
  isAtTop: boolean,
): PagedListReady<T> => ({
  kind: 'ready',
  ...RefreshedList.refresh(prev, firstPageOf(page), keyOf, isAtTop),
  loadMoreFailed: null,
});

export const appendPageTo = <T>(
  prev: PagedListReady<T>,
  page: PagedListPage<T>,
  requestedCursor: string,
  keyOf: (item: T) => string,
): PagedListReady<T> =>
  prev.cursor !== requestedCursor ? prev : {
    kind: 'ready',
    items: appendUniqueBy(prev.items, page.items, keyOf),
    cursor: page.cursor === null || page.cursor === requestedCursor ? undefined : page.cursor,
    held: prev.held,
    loadMoreFailed: null,
  };
