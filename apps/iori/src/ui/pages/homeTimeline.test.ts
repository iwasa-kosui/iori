// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { blueskyItem, localStatus, me, respondToScreen } from '../../testing/screenApi.ts';
import type { ReadingAnchor } from '../hooks/homeSnapshot.ts';
import { ITEM_KEY_ATTRIBUTE } from '../hooks/useReadingPosition.ts';
import { screenStore } from '../router/screenStore.ts';
import { HomeScreen } from './home.tsx';

const FRAME_MS = 16;
const NOW = Date.UTC(2026, 0, 2, 12, 0, 0);

const statusAt = (index: number): Status => ({
  ...localStatus,
  id: `status-${index}`,
  created_at: new Date(NOW - index * 60_000 - 1000).toISOString(),
});

const statusesOf = (count: number): readonly Status[] => Array.from({ length: count }, (_, index) => statusAt(index));

const bluesky = { ...blueskyItem, indexedAt: NOW - 500, postedAt: NOW - 500 };

let root: ReturnType<typeof createRoot>;

const settle = (frames = 6) => vi.advanceTimersByTimeAsync(FRAME_MS * frames);

const openHome = (statuses: readonly Status[], anchor?: ReadingAnchor) => {
  localStorage.setItem(
    'iori:home-snapshot:v2:user-1',
    JSON.stringify({
      savedAt: NOW,
      me,
      paging: { statuses, bluesky: { items: [bluesky] } },
      anchor,
    }),
  );
  root = createRoot(document.getElementById('root')!);
  root.render(createElement(HomeScreen as never, { key: 'home' }) as never);
};

const rowOf = (key: string): Element => document.querySelector(`[${ITEM_KEY_ATTRIBUTE}="${key}"]`)!;
const shownKeys = () =>
  [...document.querySelectorAll(`[${ITEM_KEY_ATTRIBUTE}]`)].map((row) => row.getAttribute(ITEM_KEY_ATTRIBUTE));

/** 行を描き直すと、hono はその中のボタンの listener を付け直す */
const redrawnRows = async (action: () => void): Promise<readonly (string | null)[]> => {
  const redrawn = new Set<string | null>();
  const spy = vi.spyOn(Element.prototype, 'removeEventListener').mockImplementation(function(this: Element, ...args) {
    const row = this.closest(`[${ITEM_KEY_ATTRIBUTE}]`);
    if (row !== null) redrawn.add(row.getAttribute(ITEM_KEY_ATTRIBUTE));
    EventTarget.prototype.removeEventListener.apply(this, args as never);
  });
  action();
  await settle();
  spy.mockRestore();
  return [...redrawn];
};

const press = (key: string, action: string) =>
  rowOf(key).querySelector<HTMLElement>(`[data-kbd-action="${action}"]`)!.click();

describe('ホームの一覧の描画', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    screenStore.clear();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '<main><div id="root" data-is-logged-in="true" data-user-id="user-1"></div></main>';
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    vi.stubGlobal('scrollTo', () => {});
    vi.stubGlobal('scrollBy', () => {});
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const liked = /\/statuses\/([^/]+)\/favourite$/.exec(url);
      return liked !== null && init?.method === 'POST'
        ? Response.json({ ...statusAt(Number(liked[1]!.split('-')[1])), favourited: true, favourites_count: 1 })
        : respondToScreen(input, [
          [/^\/api\/v1\/timelines\/home/, []],
          [/^\/api\/iori\/v1\/bluesky\/timeline/, {
            items: [bluesky],
            cursor: null,
            nextBefore: null,
            nextBeforeId: null,
          }],
        ]);
    });
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    flushSync(() => root.unmount());
    await settle();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('いいねで描き直すのは、押した投稿の行だけ', async () => {
    openHome(statusesOf(12));
    await settle(20);

    const redrawn = await redrawnRows(() => press('status-3', 'like'));

    expect(redrawn).toEqual(['status-3']);
    expect(rowOf('status-3').querySelector('[data-kbd-action="like"]')?.getAttribute('aria-label')).toBe(
      'いいねを取り消す（1件）',
    );
  });

  it('新着のない裏の更新では、どの行も描き直さない', async () => {
    openHome(statusesOf(12));

    expect(
      await redrawnRows(() => {
        void vi.advanceTimersByTimeAsync(FRAME_MS * 5);
      }),
    ).toEqual([]);
  });

  it('描き直さない行の時刻も、一覧が変わったときに今の時刻に合わせる', async () => {
    openHome(statusesOf(12));
    await settle(20);
    expect(rowOf('status-5').querySelector('time')?.textContent).toBe('5 分前');
    vi.setSystemTime(NOW + 10 * 60_000);

    press('status-3', 'like');
    await settle();

    expect(rowOf('status-5').querySelector('time')?.textContent).toBe('15 分前');
  });

  it('読み位置の前後だけを先に描画し、残りを足し終えると全件が元の順に並ぶ', async () => {
    const statuses = statusesOf(100);
    openHome(statuses, { key: 'status-50', offset: -20 });

    expect(shownKeys()).toContain('status-50');
    expect(shownKeys().length).toBeLessThanOrEqual(20);
    await settle(60);

    expect(shownKeys()).toEqual([`bluesky:${bluesky.feedItemId}`, ...statuses.map(({ id }) => id)]);
    expect(document.querySelectorAll('[data-timeline-spacer]')).toHaveLength(0);
  });
});
