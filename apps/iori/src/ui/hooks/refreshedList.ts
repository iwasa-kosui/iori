import { appendUniqueBy } from './appendUnique.ts';

export type ListPage<T> = Readonly<{ items: readonly T[]; cursor: string | undefined }>;

/** held は、先頭を離れて読んでいる間に届いた最新のページ。先頭に戻ったときに見せる */
export type RefreshedList<T> = ListPage<T> & Readonly<{ held: ListPage<T> | undefined }>;

type KeyOf<T> = (item: T) => string;

const of = <T>(page: ListPage<T>): RefreshedList<T> => ({ items: page.items, cursor: page.cursor, held: undefined });

/** ページが、手元の一覧の先頭から何件分に当たるか。手元とつながらなければ undefined を返す */
const coveredCount = <T>(items: readonly T[], page: ListPage<T>, keyOf: KeyOf<T>): number | undefined => {
  const positions = new Map(items.map((item, index) => [keyOf(item), index]));
  const inList = page.items.map((item) => positions.get(keyOf(item)));
  const last = inList.findLast((index) => index !== undefined);
  // 古い項目が先頭に移ると、離れた位置まで届いたように見える。間の項目を消さないように、つながらない扱いにする
  if (last === undefined || last >= page.items.length * 2) return undefined;
  // ページの末尾が手元に無ければ、手元の残りはサーバーから消えている。多く残るときは、途中への追加とみなして残す
  const isPastEnd = inList.at(-1) === undefined && items.length - last <= page.items.length;
  return isPastEnd ? items.length : last + 1;
};

/** 中身が変わらなければ手元の値を返す。同じ投稿の行を描き直さないために使う */
export const latestOf = <T>(shown: T, latest: T | undefined): T =>
  latest === undefined || JSON.stringify(latest) === JSON.stringify(shown) ? shown : latest;

/** 続きの無いページは、サーバーの一覧の全体を表す */
const isWhole = <T>(page: ListPage<T>): boolean => page.items.length === 0 || page.cursor === undefined;

const showAtTop = <T>(list: ListPage<T>, page: ListPage<T>, keyOf: KeyOf<T>): RefreshedList<T> => {
  const covered = isWhole(page) ? list.items.length : coveredCount(list.items, page, keyOf);
  if (covered === undefined) return of(page);
  const inPage = new Set(page.items.map(keyOf));
  const shown = new Map(list.items.map((item) => [keyOf(item), item]));
  const head = page.items.map((item) => latestOf(shown.get(keyOf(item)) ?? item, item));
  const rest = list.items.slice(covered).filter((item) => !inPage.has(keyOf(item)));
  return { items: [...head, ...rest], cursor: rest.length === 0 ? page.cursor : list.cursor, held: undefined };
};

const updateInPlace = <T>(items: readonly T[], page: ListPage<T>, keyOf: KeyOf<T>): readonly T[] => {
  const latest = new Map(page.items.map((item) => [keyOf(item), item]));
  return items.map((item) => latestOf(item, latest.get(keyOf(item))));
};

export const RefreshedList = {
  of,
  refresh: <T>(list: RefreshedList<T>, page: ListPage<T>, keyOf: KeyOf<T>, isAtTop: boolean): RefreshedList<T> => {
    if (list.items.length === 0 || isAtTop) return showAtTop(list, page, keyOf);
    const items = updateInPlace(list.items, page, keyOf);
    const hasSameHead = page.items.every((item, index) => {
      const shown = list.items[index];
      return shown !== undefined && keyOf(shown) === keyOf(item);
    });
    const isShorter = isWhole(page) && page.items.length < list.items.length;
    return { items, cursor: list.cursor, held: hasSameHead && !isShorter ? undefined : page };
  },
  /** 届いているのに、まだ見せていない新しい項目 */
  newItems: <T>({ items, held }: RefreshedList<T>, keyOf: KeyOf<T>): readonly T[] => {
    if (held === undefined) return [];
    const shown = new Set(items.map(keyOf));
    const lastShown = held.items.findLastIndex((item) => shown.has(keyOf(item)));
    // 項目が消えると、最後の見せている項目より後ろに古い項目が繰り上がる
    const newer = lastShown < 0 ? held.items : held.items.slice(0, lastShown);
    return newer.filter((item) => !shown.has(keyOf(item)));
  },
  append: <T>(
    list: RefreshedList<T>,
    page: ListPage<T>,
    requestedCursor: string,
    keyOf: KeyOf<T>,
  ): RefreshedList<T> =>
    list.cursor !== requestedCursor ? list : {
      ...list,
      items: appendUniqueBy(list.items, page.items, keyOf),
      cursor: page.items.length === 0 || page.cursor === requestedCursor ? undefined : page.cursor,
    },
  showHeld: <T>(list: RefreshedList<T>, keyOf: KeyOf<T>): RefreshedList<T> =>
    list.held === undefined ? list : showAtTop(list, list.held, keyOf),
  /** 見せる前のページにも、投稿への操作を反映する */
  mapItems: <T>(list: RefreshedList<T>, map: (items: readonly T[]) => readonly T[]): RefreshedList<T> => {
    const items = map(list.items);
    const heldItems = list.held === undefined ? undefined : map(list.held.items);
    if (items === list.items && heldItems === list.held?.items) return list;
    return {
      items,
      cursor: list.cursor,
      held: list.held === undefined || heldItems === undefined ? undefined : { ...list.held, items: heldItems },
    };
  },
} as const;
