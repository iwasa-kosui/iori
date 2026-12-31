// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { localStatus } from '../../testing/screenApi.ts';
import type { HomeItem } from './homeFeed.ts';
import { readHomeSnapshot, type ReadingAnchor } from './homeSnapshot.ts';
import { ITEM_KEY_ATTRIBUTE, useReadingPosition } from './useReadingPosition.ts';
import type { TimelineData } from './useTimeline.ts';

const FRAME_MS = 16;
const DEBOUNCE_MS = 600;

const statuses = ['first', 'second', 'third'].map((id) => ({ ...localStatus, id }));
const items = statuses.map((status): HomeItem => ({ kind: 'status', status }));
const data = {
  me: { ...localStatus.account },
  statuses,
  followers: [],
  following: [],
  nextMaxId: undefined,
  bluesky: { items: [], cursor: undefined },
} as unknown as TimelineData;

const Timeline = ({ initialAnchor }: Readonly<{ initialAnchor: ReadingAnchor | undefined }>) => {
  useReadingPosition({ items, data, saved: { anchor: initialAnchor, heights: new Map() } });
  return createElement(
    'ul',
    {},
    ...statuses.map(({ id }) => createElement('li', { key: id, [ITEM_KEY_ATTRIBUTE]: id }, id)),
  );
};

let root: ReturnType<typeof createRoot>;

const showTimeline = async (initialAnchor?: ReadingAnchor) => {
  root.render(createElement(Timeline as never, { key: 'timeline', initialAnchor }) as never);
  await vi.advanceTimersByTimeAsync(FRAME_MS * 3 + DEBOUNCE_MS);
};

const leave = () => flushSync(() => root.render(createElement('p', { key: 'next' }, '次の画面') as never));

/** 1件の高さを 100px として、上端が y の位置まで読み進める */
const scrollTo = (y: number) => {
  vi.stubGlobal('scrollY', y);
  window.dispatchEvent(new Event('scroll'));
};

describe('useReadingPosition', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    document.body.innerHTML = '<div id="root" data-user-id="user-1"></div>';
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    vi.stubGlobal('scrollY', 0);
    vi.stubGlobal('scrollBy', () => {});
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function(this: Element) {
      const top = [...this.parentElement!.children].indexOf(this) * 100 - window.scrollY;
      return { top, bottom: top + 100 } as DOMRect;
    });
    root = createRoot(document.getElementById('root')!);
  });

  afterEach(async () => {
    root.unmount();
    await vi.advanceTimersByTimeAsync(FRAME_MS);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('スクロールの直後、次のフレームより前に外れても、読み位置を保存する', async () => {
    await showTimeline();
    scrollTo(130);

    leave();

    expect(readHomeSnapshot()?.anchor).toEqual({ key: 'second', offset: -30 });
  });

  it('保存を待つ間に外れても、読み位置を保存する', async () => {
    await showTimeline();
    scrollTo(230);
    await vi.advanceTimersByTimeAsync(FRAME_MS);
    expect(readHomeSnapshot()?.anchor).toBeUndefined();

    leave();

    expect(readHomeSnapshot()?.anchor).toEqual({ key: 'third', offset: -30 });
  });

  it('保存していない変更がなければ、外れるときに書き込まない', async () => {
    await showTimeline();
    localStorage.clear();

    leave();

    expect(localStorage).toHaveLength(0);
  });

  it('読み位置の復元中に外れても、復元する位置を変えない', async () => {
    await showTimeline({ key: 'third', offset: -30 });
    scrollTo(130);

    leave();

    expect(readHomeSnapshot()?.anchor).toEqual({ key: 'third', offset: -30 });
  });
});
