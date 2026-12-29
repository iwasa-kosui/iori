import { afterEach, describe, expect, it, vi } from 'vitest';

import { showToast } from './toast.ts';

// popover に対応していないブラウザーは、showPopover を持たず、:popover-open の照合で例外を投げる
const element = () => ({
  hidden: false,
  className: '',
  textContent: '',
  setAttribute: () => {},
  matches: (selector: string): boolean => {
    throw new SyntaxError(`'${selector}' is not a valid selector`);
  },
  append: () => {},
});

describe('showToast', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('popover に対応していなくても、例外を出さずに表示して消す', () => {
    vi.useFakeTimers();
    const created: ReturnType<typeof element>[] = [];
    vi.stubGlobal('document', {
      body: { append: () => {} },
      querySelectorAll: () => [],
      createElement: () => {
        const next = element();
        created.push(next);
        return next;
      },
    });

    showToast('保存しました');

    expect(created[0]).toMatchObject({ hidden: false, textContent: '保存しました' });
    vi.runAllTimers();
    expect(created[0]!.hidden).toBe(true);
  });
});
