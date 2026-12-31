import { describe, expect, it } from 'vitest';

import { type ItemBox, planMove, Selection, type Viewport } from './selection.ts';

const viewport: Viewport = { top: 10, bottom: 810 };

/** 上端の位置と高さから、間を 12px 空けて並べる */
const boxes = (firstTop: number, heights: readonly number[]): readonly ItemBox[] => {
  let top = firstTop;
  return heights.map((height, index) => {
    const box = { id: `p${index}`, top, bottom: top + height };
    top += height + 12;
    return box;
  });
};

describe('Selection', () => {
  const selected = Selection.of('b', ['a', 'b', 'c']);

  it('新しい投稿が先頭に入っても、同じ投稿を選び続ける', () => {
    expect(Selection.reconcile(selected, ['x', 'a', 'b', 'c'])).toMatchObject({ kind: 'selected', id: 'b' });
  });

  it('選択中の投稿が消えたら次の投稿、無ければ前の投稿に移す', () => {
    expect(Selection.reconcile(selected, ['x', 'a', 'c'])).toMatchObject({ id: 'c' });
    expect(Selection.reconcile(selected, ['a'])).toMatchObject({ id: 'a' });
  });

  describe('自分のリポストを取り消したとき', () => {
    const postIdOf = (id: string) => id.startsWith('r') ? 'b' : id;
    const repost = Selection.of('r1', ['a', 'r1', 'c'], 'b');

    it('元の投稿の行に置き換わったら、その行を選び続ける', () => {
      expect(Selection.reconcile(repost, ['a', 'b', 'c'], postIdOf)).toMatchObject({ id: 'b', postId: 'b' });
    });

    it('行が消えたら、同じ投稿の別の行に移す', () => {
      const listed = Selection.of('r1', ['a', 'r1', 'c', 'r2'], 'b');

      expect(Selection.reconcile(listed, ['a', 'c', 'r2'], postIdOf)).toMatchObject({ id: 'r2', postId: 'b' });
    });
  });

  it('自分のリポストの行が先頭に入っても、選んでいる行は変えない', () => {
    expect(Selection.reconcile(selected, ['r1', 'a', 'b', 'c'], (id) => id === 'r1' ? 'b' : id))
      .toMatchObject({ id: 'b' });
  });

  it('残る投稿が無ければ選択を外す', () => {
    expect(Selection.reconcile(selected, ['y', 'z'])).toEqual(Selection.none);
  });
});

describe('planMove', () => {
  it('選択が無ければ、今見えている中の一番上の投稿から始める', () => {
    const items = boxes(-700, [300, 300, 300, 300]);

    expect(planMove('next', items, undefined, viewport)).toEqual({ kind: 'select', id: 'p3', align: true });
    expect(planMove('previous', items, undefined, viewport)).toEqual({ kind: 'select', id: 'p3', align: true });
  });

  it('選択中の投稿が画面の外にあるときも、見えている投稿から始める', () => {
    const items = boxes(-700, [300, 300, 300, 300]);

    expect(planMove('next', items, 'p0', viewport)).toEqual({ kind: 'select', id: 'p3', align: true });
  });

  it('画面を1つの投稿が覆っていれば、位置を変えずにその投稿を選ぶ', () => {
    expect(planMove('next', boxes(-500, [3000, 200]), undefined, viewport))
      .toEqual({ kind: 'select', id: 'p0', align: false });
  });

  it('次の投稿へ移り、上端をそろえる', () => {
    expect(planMove('next', boxes(10, [300, 300]), 'p0', viewport)).toEqual({ kind: 'select', id: 'p1', align: true });
    expect(planMove('previous', boxes(-302, [300, 300]), 'p1', viewport))
      .toEqual({ kind: 'select', id: 'p0', align: true });
  });

  it('画面より長い投稿は、次へ移る前に画面の高さずつ読み進める', () => {
    expect(planMove('next', boxes(10, [2000, 300]), 'p0', viewport)).toEqual({ kind: 'scroll', by: 752 });
    expect(planMove('next', boxes(-742, [2000, 300]), 'p0', viewport)).toEqual({ kind: 'scroll', by: 448 });
    expect(planMove('next', boxes(-1190, [2000, 300]), 'p0', viewport))
      .toEqual({ kind: 'select', id: 'p1', align: true });
  });

  it('次の投稿の先頭が見えていたら、次へ移る', () => {
    expect(planMove('next', boxes(-400, [1100, 300]), 'p0', viewport))
      .toEqual({ kind: 'select', id: 'p1', align: true });
  });

  it('末尾の長い投稿は、下端まで読み進めて止まる', () => {
    expect(planMove('next', boxes(10, [1000]), 'p0', viewport)).toEqual({ kind: 'scroll', by: 200 });
    expect(planMove('next', boxes(-190, [1000]), 'p0', viewport)).toEqual({ kind: 'stay' });
  });

  it('先頭で k を押すと、隠れた上端まで戻る', () => {
    expect(planMove('previous', boxes(-100, [500]), 'p0', viewport))
      .toEqual({ kind: 'select', id: 'p0', align: true });
    expect(planMove('previous', boxes(10, [500]), 'p0', viewport)).toEqual({ kind: 'stay' });
  });

  it('投稿が無ければ何もしない', () => {
    expect(planMove('next', [], undefined, viewport)).toEqual({ kind: 'stay' });
  });
});
