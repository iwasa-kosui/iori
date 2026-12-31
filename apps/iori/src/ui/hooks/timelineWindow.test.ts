import { describe, expect, it } from 'vitest';

import { ASSUMED_ITEM_HEIGHT_PX, spacerHeight, TimelineWindow } from './timelineWindow.ts';

const keysOf = (count: number): readonly string[] => Array.from({ length: count }, (_, index) => `item-${index}`);

const widenUntilAll = (keys: readonly string[], start: TimelineWindow): number => {
  let window = start;
  for (let steps = 0; steps < 1000; steps++) {
    if (window.kind === 'all') return steps;
    window = TimelineWindow.widen(window, keys);
  }
  return Number.POSITIVE_INFINITY;
};

describe('TimelineWindow', () => {
  it('読み位置の前後だけから始め、足すたびに両側へ広がり、最後は全件になる', () => {
    const keys = keysOf(300);
    const first = TimelineWindow.around(keys, 'item-150');

    expect(TimelineWindow.rangeOf(first, keys)).toEqual({ from: 145, to: 165 });
    expect(TimelineWindow.rangeOf(TimelineWindow.widen(first, keys), keys)).toEqual({ from: 135, to: 175 });
    expect(widenUntilAll(keys, first)).toBeLessThan(20);
  });

  it('全件が収まる一覧では、最初から全件を描画する', () => {
    expect(TimelineWindow.around(keysOf(15), undefined)).toBe(TimelineWindow.all);
    expect(TimelineWindow.around([], undefined)).toBe(TimelineWindow.all);
  });

  it('途中で新着が先頭に足されても、描画済みの項目を外さない', () => {
    const keys = keysOf(300);
    const window = TimelineWindow.around(keys, 'item-150');
    const withNewer = ['new-1', 'new-2', ...keys];

    const { from, to } = TimelineWindow.rangeOf(window, withNewer);

    expect(withNewer.slice(from, to)).toEqual(keys.slice(145, 165));
  });

  it('先頭で読んでいる間に届いた新着は、すぐに描画する', () => {
    const keys = keysOf(100);
    const window = TimelineWindow.around(keys, undefined);

    expect(TimelineWindow.rangeOf(window, ['new-1', ...keys])).toEqual({ from: 0, to: 16 });
  });

  it('起点の項目が一覧から消えたら、全件を描画する', () => {
    const keys = keysOf(100);
    const window = TimelineWindow.around(keys, 'item-50');

    expect(TimelineWindow.rangeOf(window, keys.filter((key) => key !== 'item-50'))).toEqual({ from: 0, to: 99 });
  });

  it('保存した読み位置が一覧にないときは、先頭から描画する', () => {
    const keys = keysOf(100);

    expect(TimelineWindow.rangeOf(TimelineWindow.around(keys, 'missing'), keys)).toEqual({ from: 0, to: 15 });
  });
});

describe('spacerHeight', () => {
  it('高さを知らない項目は、おおよその高さで数える', () => {
    expect(spacerHeight(['a', 'b'], new Map([['a', 320]]))).toBe(320 + ASSUMED_ITEM_HEIGHT_PX);
  });
});
