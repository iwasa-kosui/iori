import { describe, expect, it } from 'vitest';

import { type ListPage, RefreshedList } from './refreshedList.ts';

type Item = Readonly<{ id: string; count: number }>;

const keyOf = (item: Item): string => item.id;
const item = (id: string, count = 0): Item => ({ id, count });
const range = (from: number, to: number, count = 0): readonly Item[] =>
  Array.from({ length: to - from + 1 }, (_, index) => item(`p${from + index}`, count));
const pageOf = (items: readonly Item[], cursor?: string): ListPage<Item> => ({ items, cursor });
const listOf = (items: readonly Item[], cursor?: string) => RefreshedList.of(pageOf(items, cursor));
const ids = (items: readonly Item[] | undefined) => items?.map(({ id }) => id);

describe('RefreshedList.refresh', () => {
  const loaded = listOf(range(1, 60), 'after-p60');

  it('先頭にいるときは、新しい項目を足し、続きまで読み込んだ項目とカーソルを残す', () => {
    const next = RefreshedList.refresh(loaded, pageOf([item('new'), ...range(1, 19, 5)], 'after-p19'), keyOf, true);

    expect(ids(next.items)).toEqual(['new', ...ids(range(1, 60))!]);
    expect(next.items[1]?.count).toBe(5);
    expect(next.cursor).toBe('after-p60');
    expect(next.held).toBeUndefined();
  });

  it('先頭を離れているときは、件数と並びを変えずに、同じ項目の中身だけを新しくする', () => {
    const next = RefreshedList.refresh(loaded, pageOf([item('new'), ...range(1, 19, 5)], 'after-p19'), keyOf, false);

    expect(ids(next.items)).toEqual(ids(range(1, 60)));
    expect(next.items.map(({ count }) => count).slice(17, 21)).toEqual([5, 5, 0, 0]);
    expect(next.cursor).toBe('after-p60');
  });

  it('先頭を離れている間に届いた項目は、先頭に戻ったときに足す', () => {
    const page = pageOf([item('new'), ...range(1, 19)], 'after-p19');
    const held = RefreshedList.refresh(loaded, page, keyOf, false);

    expect(ids(RefreshedList.showHeld(held, keyOf).items)).toEqual(['new', ...ids(range(1, 60))!]);
    expect(RefreshedList.showHeld(held, keyOf).held).toBeUndefined();
  });

  it('1ページ目の範囲でサーバーから消えた項目を外し、範囲の外の項目は残す', () => {
    const withoutP3 = pageOf([...range(1, 2), ...range(4, 21)], 'after-p21');

    const next = RefreshedList.refresh(loaded, withoutP3, keyOf, true);

    expect(ids(next.items)).toEqual(ids(range(1, 60))!.filter((id) => id !== 'p3'));
  });

  it('1ページ分だけ持っているときも、サーバーから消えた末尾の項目を残さない', () => {
    const cached = listOf(range(1, 20), 'after-p20');
    const page = pageOf([...range(1, 19), item('p21')], 'after-p21');

    expect(RefreshedList.refresh(cached, page, keyOf, true)).toEqual(RefreshedList.of(page));
  });

  it('離れた位置の項目が先頭に移っても、間の項目を消さない', () => {
    const next = RefreshedList.refresh(loaded, pageOf([item('p50'), ...range(1, 19)], 'after-p19'), keyOf, true);

    expect(ids(next.items)).toEqual(['p50', ...ids(range(1, 60))!.filter((id) => id !== 'p50')]);
  });

  it('新しい項目が1ページを超えて手元とつながらないときは、抜けのある一覧を作らない', () => {
    const page = pageOf(range(100, 119), 'after-p119');

    expect(RefreshedList.refresh(loaded, page, keyOf, true)).toEqual(RefreshedList.of(page));
    expect(ids(RefreshedList.refresh(loaded, page, keyOf, false).items)).toEqual(ids(range(1, 60)));
  });

  it('手元が1ページ目の範囲に収まるときは、続きのカーソルも新しくする', () => {
    const next = RefreshedList.refresh(listOf(range(1, 5)), pageOf(range(1, 20), 'after-p20'), keyOf, true);

    expect(ids(next.items)).toEqual(ids(range(1, 20)));
    expect(next.cursor).toBe('after-p20');
  });
});

describe('サーバーの一覧が手元より短くなったとき', () => {
  const loaded = listOf(range(1, 60), 'after-p60');

  it.each([['5件', pageOf(range(1, 5))], ['0件', pageOf([])]])(
    '%s になったら、読んでいる間は並びを変えず、先頭に戻ったときに消えた項目を外す',
    (_, page) => {
      const reading = RefreshedList.refresh(loaded, page, keyOf, false);

      expect(ids(reading.items)).toEqual(ids(range(1, 60)));
      expect(RefreshedList.showHeld(reading, keyOf)).toEqual(RefreshedList.of(page));
    },
  );

  it('先頭にいれば、消えた項目をすぐに外す', () => {
    const page = pageOf(range(1, 5));

    expect(RefreshedList.refresh(loaded, page, keyOf, true)).toEqual(RefreshedList.of(page));
  });

  it('続きのあるページが手元の先頭と同じなら、見せる前のページを持たない', () => {
    expect(RefreshedList.refresh(loaded, pageOf(range(1, 20), 'after-p20'), keyOf, false).held).toBeUndefined();
  });
});

describe('RefreshedList.newItems', () => {
  const loaded = listOf(range(1, 20), 'after-p20');
  const newItemsIn = (page: ListPage<Item>) =>
    ids(RefreshedList.newItems(RefreshedList.refresh(loaded, page, keyOf, false), keyOf));

  it('見せる前の新着だけを数え、消えた項目の分だけ繰り上がった古い項目は数えない', () => {
    expect(newItemsIn(pageOf([item('new'), ...range(1, 2), ...range(4, 20)], 'after-p20'))).toEqual(['new']);
    expect(newItemsIn(pageOf([...range(2, 20), item('p21')], 'after-p21'))).toEqual([]);
  });

  it('手元とつながらないページは、すべて新着として数える', () => {
    expect(newItemsIn(pageOf(range(100, 119), 'after-p119'))).toHaveLength(20);
  });
});

describe('RefreshedList.mapItems', () => {
  it('見せる前の項目にも、投稿への操作を反映する', () => {
    const held = RefreshedList.refresh(
      listOf(range(1, 60)),
      pageOf([item('new'), ...range(1, 19)], 'after-p19'),
      keyOf,
      false,
    );

    const removed = RefreshedList.mapItems(held, (items) => items.filter(({ id }) => id !== 'new'));

    expect(ids(RefreshedList.showHeld(removed, keyOf).items)).toEqual(ids(range(1, 60)));
  });

  it('変わる項目が無ければ、同じ一覧を返す', () => {
    const list = listOf(range(1, 3));

    expect(RefreshedList.mapItems(list, (items) => items)).toBe(list);
  });
});

describe('RefreshedList.append', () => {
  const first = listOf(range(1, 2), 'after-p2');

  it('続きを足し、カーソルを進める', () => {
    const next = RefreshedList.append(first, pageOf(range(2, 4), 'after-p4'), 'after-p2', keyOf);

    expect(ids(next.items)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(next.cursor).toBe('after-p4');
  });

  it('続きを待つ間に一覧が置き換わっていたら、古い続きを足さない', () => {
    const replaced = listOf(range(100, 119), 'after-p119');

    expect(RefreshedList.append(replaced, pageOf(range(3, 4), 'after-p4'), 'after-p2', keyOf)).toBe(replaced);
  });

  it.each([['空のページ', pageOf([], 'x')], ['同じカーソル', pageOf(range(3, 3), 'after-p2')]])(
    '%s が返ったら、続きの読み込みを終える',
    (_, page) => {
      expect(RefreshedList.append(first, page, 'after-p2', keyOf).cursor).toBeUndefined();
    },
  );
});
