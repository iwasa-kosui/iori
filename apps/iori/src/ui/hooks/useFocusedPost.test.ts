import { describe, expect, it } from 'vitest';

import { missingRoom } from './useFocusedPost.ts';

describe('返信元の分だけスクロールするのに足りない高さ', () => {
  const page = { scrollY: 0, viewportHeight: 800, documentHeight: 1000 };

  it('足した後の文書に余りがあれば0', () => {
    expect(missingRoom({ ...page, inserted: 200 })).toBe(0);
  });

  it('余りが足りなければ、足りない分を返す', () => {
    expect(missingRoom({ ...page, inserted: 300 })).toBe(100);
    expect(missingRoom({ ...page, scrollY: 50, inserted: 300 })).toBe(150);
  });
});
