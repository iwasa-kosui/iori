// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { pushScreenUrl, replaceScreenUrl } from './screenUrl.ts';

const state = { key: 'entry-1', index: 3 };

describe('画面の中での URL の変更', () => {
  beforeEach(() => window.history.replaceState(state, '', '/likes'));

  it('URL を足したら、履歴の目印を1つ進める', () => {
    const before = window.history.length;

    pushScreenUrl('/likes?source=bluesky');

    expect(window.location.search).toBe('?source=bluesky');
    expect(window.history.state).toEqual({ key: expect.not.stringMatching(/^entry-1$/), index: 4 });
    expect(window.history.length).toBe(before + 1);
  });

  it('URL を書き換えても、履歴の件数と state を変えない', () => {
    const before = window.history.length;

    replaceScreenUrl('/likes?source=bluesky');

    expect(window.location.search).toBe('?source=bluesky');
    expect(window.history.state).toEqual(state);
    expect(window.history.length).toBe(before);
  });
});
