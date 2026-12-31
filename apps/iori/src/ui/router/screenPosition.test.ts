import { describe, expect, it } from 'vitest';

import { type ScreenPosition, ScreenPositions } from './screenPosition.ts';

const at = (y: number): ScreenPosition => ({ y, anchor: undefined });

describe('ScreenPositions', () => {
  it('最近の50件だけを残し、上書きした履歴は新しい順に並べ直す', () => {
    const first = ScreenPositions.save(ScreenPositions.empty, 'a', at(1));
    const filled = Array.from({ length: 49 }, (_, index) => `k${index}`)
      .reduce((positions, key) => ScreenPositions.save(positions, key, at(0)), first);
    const touched = ScreenPositions.save(filled, 'a', at(2));

    const next = ScreenPositions.save(touched, 'new', at(3));

    expect(next.size).toBe(50);
    expect(next.get('a')).toEqual(at(2));
    expect(next.has('k0')).toBe(false);
  });

  it('文書を読み直しても使えるように、文字列にして読み戻せる', () => {
    const position = { y: 800, anchor: { key: 'post-1', offset: -20 }, origin: { href: '/likes', itemId: 'post-1' } };
    const positions = ScreenPositions.save(ScreenPositions.empty, 'a', position);

    expect(ScreenPositions.parse(ScreenPositions.serialize(positions)).get('a')).toEqual(position);
  });

  it.each([null, '{', '{}', '[1]', '[["a",{"y":"1"}]]'])('壊れた値 %s は捨てる', (raw) => {
    expect(ScreenPositions.parse(raw).size).toBe(0);
  });
});
