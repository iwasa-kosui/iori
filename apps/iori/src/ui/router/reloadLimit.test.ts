// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { takeReload } from './reloadLimit.ts';

describe('takeReload', () => {
  beforeEach(() => sessionStorage.clear());

  it('同じ URL は30秒に1回だけ許し、別の URL と30秒後は許す', () => {
    expect(takeReload('/likes', 0)).toBe(true);
    expect(takeReload('/likes', 29_999)).toBe(false);
    expect(takeReload('/likes', 30_000)).toBe(true);
    expect(takeReload('/feeds', 30_001)).toBe(true);
  });
});
