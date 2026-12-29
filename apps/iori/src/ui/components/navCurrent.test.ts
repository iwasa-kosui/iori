import { describe, expect, it } from 'vitest';

import { isCurrentNav } from './navCurrent.ts';

describe('isCurrentNav', () => {
  it.each([
    ['/', '/', true],
    ['/', '/search', false],
    ['/settings', '/settings/passkeys', true],
    ['/messages', '/messages/fediverse/abc', true],
    ['/likes', '/likesx', false],
    ['/search', undefined, false],
  ])('%s の項目は、%s を表示中かどうかを返す', (href, pathname, expected) => {
    expect(isCurrentNav(href, pathname)).toBe(expected);
  });
});
