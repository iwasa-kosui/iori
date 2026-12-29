import { describe, expect, it } from 'vitest';

import { menuPosition } from './menuPosition.ts';

const viewport = { width: 390, height: 800 };
const menu = { width: 224, height: 140 };

describe('menuPosition', () => {
  it('起点の右端にそろえて、下に出す', () => {
    expect(menuPosition({ top: 100, bottom: 140, right: 370 }, menu, viewport)).toEqual({ top: 144, left: 146 });
  });

  it('下に入らなければ、起点の上に出す', () => {
    expect(menuPosition({ top: 700, bottom: 740, right: 370 }, menu, viewport).top).toBe(556);
  });

  it('起点が画面の左端や右端にあっても、画面の中に収める', () => {
    expect(menuPosition({ top: 100, bottom: 140, right: 60 }, menu, viewport).left).toBe(12);
    expect(menuPosition({ top: 100, bottom: 140, right: 390 }, menu, viewport).left).toBe(154);
  });
});
