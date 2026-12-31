// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { describe, expect, it, vi } from 'vitest';

import { useSendFailure } from './useSendFailure.ts';

describe('useSendFailure', () => {
  it('表示中は画面だけに、画面を離れた後は移った先のお知らせにも出す', () => {
    document.body.innerHTML = '<div id="root"></div>';
    const root = createRoot(document.getElementById('root')!);
    let report: ReturnType<typeof useSendFailure> = () => {};
    const Form = () => {
      report = useSendFailure();
      return null;
    };
    const show = vi.fn();
    root.render(createElement(Form as never, { key: 'form' }) as never);

    report('送れませんでした', show);
    expect(document.querySelector('.toast')).toBeNull();
    flushSync(() => root.render(createElement('p', { key: 'next' }) as never));
    report('送れませんでした', show);

    expect(show).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.toast')?.textContent).toBe('送れませんでした');
    root.unmount();
  });
});
