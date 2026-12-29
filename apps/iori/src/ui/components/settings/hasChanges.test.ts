import { describe, expect, it } from 'vitest';

import { hasChanges } from './hasChanges.ts';

describe('hasChanges', () => {
  it('キーの順序や改行コードだけの違いは、変更にしない', () => {
    expect(hasChanges({ a: '1\r\n2', b: ['x'] }, { b: ['x'], a: '1\n2' })).toBe(false);
  });

  it.each([
    [{ a: '1' }, { a: '2' }],
    [{ a: null }, { a: 'UTC' }],
    [{ a: ['x'] }, { a: ['x', 'y'] }],
    [{}, { a: false }],
  ])('値が違えば変更にする（%j と %j）', (saved, draft) => {
    expect(hasChanges<unknown>(saved, draft)).toBe(true);
  });
});
