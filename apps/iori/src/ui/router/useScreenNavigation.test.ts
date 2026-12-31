// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type ScreenNavigation, useScreenNavigation } from './useScreenNavigation.ts';

let root: ReturnType<typeof createRoot>;
let navigation: ScreenNavigation;

const Screen = () => {
  navigation = useScreenNavigation();
  return createElement('p', {}, '表示中');
};

describe('useScreenNavigation', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/users/alice');
    root = createRoot(document.body.appendChild(document.createElement('div')));
    root.render(createElement(Screen as never, { key: 'screen' }) as never);
  });

  afterEach(() => {
    root.unmount();
    document.body.replaceChildren();
  });

  // jsdom は同じ文書の中の移動だけを実行する
  it.each(['assign', 'replace'] as const)('表示中の画面からの %s は、その URL へ移る', (move) => {
    navigation[move]('#moved');

    expect(window.location.hash).toBe('#moved');
  });

  it.each(['assign', 'replace'] as const)('外れた画面からの %s は、次の画面の URL を変えない', (move) => {
    flushSync(() => root.render(createElement('p', { key: 'next' }, '次の画面') as never));
    window.history.replaceState(null, '', '/notifications');

    navigation[move]('#moved');

    expect(window.location.href).toMatch(/\/notifications$/);
  });
});
