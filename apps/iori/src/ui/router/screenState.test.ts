// @vitest-environment jsdom
import type { FC } from 'hono/jsx';
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Notification, Status } from '../../adaptor/mastodon/entities.ts';
import { blueskyItem, localStatus, notification, remoteAccount, respondToScreen } from '../../testing/screenApi.ts';
import { ArticlesScreen } from '../pages/articles.tsx';
import { BlueskyFeedsScreen } from '../pages/blueskyFeeds.tsx';
import { BlueskyProfileScreen } from '../pages/blueskyProfile.tsx';
import { BookmarksScreen } from '../pages/bookmarks.tsx';
import { FederatedTimelineScreen } from '../pages/federatedTimeline.tsx';
import { HomeScreen } from '../pages/home.tsx';
import { LikedPostsScreen } from '../pages/likedPosts.tsx';
import { NotificationsScreen } from '../pages/notifications.tsx';
import { RemoteUserScreen } from '../pages/remoteUser.tsx';
import { SearchScreen } from '../pages/search.tsx';
import { SettingsScreen } from '../pages/settings.tsx';
import type { ScreenProps } from './screen.ts';
import { screenStore } from './screenStore.ts';
import { ScreenPath } from './useScreenState.ts';

const FRAME_MS = 16;
const PAGE_SIZE = 20;
const TOTAL = 60;

const NOW = Date.UTC(2026, 0, 2, 12, 0, 0);
const statusAt = (index: number): Status => ({
  ...localStatus,
  id: `post-${index}`,
  created_at: new Date(NOW - index * 60_000).toISOString(),
  content: `<p>本文${index}。</p>`,
  ...(index === 3 ? { account: remoteAccount } : {}),
});

type Override = readonly [RegExp, (url: URL, init: RequestInit | undefined) => unknown];

const statusPages = (total: number): Override[1] => (url) => {
  if (url.searchParams.has('since_id')) return [];
  const from = Number(url.searchParams.get('max_id')?.split('-')[1] ?? -1) + 1;
  return from >= total ? [] : Array.from({ length: pageSize }, (_, index) => statusAt(from + index));
};
const pageOfStatuses = statusPages(TOTAL);
const never = () => new Promise<never>(() => {});

const changed = (url: URL, values: Partial<Status>): Status => ({
  ...statusAt(Number(/post-(\d+)/.exec(url.pathname)![1])),
  ...values,
});

let overrides: readonly Override[];
let pageSize = PAGE_SIZE;
let held: Array<() => void> | undefined;
let root: ReturnType<typeof createRoot>;
let visits = 0;

const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(String(input), 'https://iori.test');
  if (held !== undefined) await new Promise<void>((resolve) => held!.push(resolve));
  const found = overrides.find(([pattern]) => pattern.test(url.pathname));
  if (found === undefined) return respondToScreen(input);
  const headers = new Headers();
  const body = await found[1](url, init);
  if (Array.isArray(body) && body.length === pageSize) {
    headers.set('Link', `<https://iori.test${url.pathname}?max_id=${body.at(-1).id}>; rel="next"`);
  }
  return Response.json(body, { headers });
};

const settle = (frames = 40) => vi.advanceTimersByTimeAsync(FRAME_MS * frames);

const open = (Screen: FC<ScreenProps>, url: string) => {
  window.history.pushState(null, '', url);
  const { pathname } = window.location;
  visits += 1;
  flushSync(() =>
    root.render(
      createElement(
        ScreenPath.Provider as never,
        { key: `visit-${visits}`, value: pathname },
        createElement(Screen as never, { pathname }),
      ) as never,
    )
  );
};

const holdResponses = () => {
  held = [];
};
const releaseResponses = async () => {
  while (held !== undefined && held.length > 0) {
    held.splice(0).forEach((release) => release());
    await settle(2);
  }
  held = undefined;
  await settle();
};

const text = () => document.getElementById('root')!.textContent;
const shownPosts = () =>
  [...document.querySelectorAll('[data-kbd-post]')].map((post) => post.getAttribute('data-kbd-post'));
const actionOf = (postId: string, action: string) =>
  document.querySelector<HTMLElement>(`[data-kbd-post="${postId}"] [data-kbd-action="${action}"]`)!;
const scrollTo = (y: number) => {
  vi.stubGlobal('scrollY', y);
  window.dispatchEvent(new Event('scroll'));
};

/** 行を数えて位置を決めると、件数の2乗の時間がかかる */
const placeRowsEvery100px = () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function(this: Element) {
    const index = Number(this.getAttribute('data-item-key')?.split('-')[1] ?? -1);
    const top = index * 100 - window.scrollY;
    return { top, bottom: top + 100, width: 100, height: 100 } as DOMRect;
  });
};

const newItemsButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button[data-kbd-top-bar]')].map((button) => button.textContent);

const gate = () => {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
};

describe('画面を離れて戻ったとき', () => {
  beforeEach(() => {
    // 直前の操作の記録が、次のテストの応答に重ならないようにする
    vi.useFakeTimers({ now: NOW + visits * 60_000 });
    screenStore.clear();
    sessionStorage.clear();
    localStorage.clear();
    document.body.innerHTML = '<main><div id="root" data-is-logged-in="true" data-user-id="user-1"></div></main>';
    root = createRoot(document.getElementById('root')!);
    held = undefined;
    pageSize = PAGE_SIZE;
    overrides = [
      [/^\/api\/v1\/statuses\/[^/]+\/favourite$/, (url) => changed(url, { favourited: true, favourites_count: 1 })],
      [/^\/api\/v1\/statuses\/[^/]+\/bookmark$/, (url) => changed(url, { bookmarked: true })],
      [/^\/api\/v1\/statuses\/post-\d+$/, () => ({})],
      [/^\/api\/v1\/(timelines\/(home|public)|favourites|bookmarks)/, pageOfStatuses],
    ];
    vi.stubGlobal('fetch', respond);
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    vi.stubGlobal('scrollTo', () => {});
    vi.stubGlobal('scrollBy', () => {});
    vi.stubGlobal('scrollY', 0);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    held = undefined;
    root.unmount();
    await settle();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each<readonly [string, FC<ScreenProps>, string]>([
    ['/', HomeScreen, '本文0。'],
    ['/notifications', NotificationsScreen, 'ボブ'],
    ['/likes', LikedPostsScreen, '本文0。'],
    ['/likes?source=bluesky', LikedPostsScreen, 'Bluesky の本文'],
    ['/bookmarks', BookmarksScreen, '本文0。'],
    ['/bookmarks?source=bluesky', BookmarksScreen, 'Bluesky の本文'],
    ['/articles', ArticlesScreen, '記事の題名'],
    ['/feeds', BlueskyFeedsScreen, 'Bluesky の本文'],
    ['/federated', FederatedTimelineScreen, '本文0。'],
    ['/settings', SettingsScreen, 'アリス'],
  ])('%s は、API の応答を待たずに前の内容を出す', async (url, Screen, loadedText) => {
    overrides = [
      ...overrides,
      [/^\/api\/iori\/v1\/bluesky\/(liked-posts|bookmarks|likes)/, () => ({ items: [blueskyItem], cursor: null })],
    ];
    open(Screen, url);
    await settle();
    expect(text()).toContain(loadedText);
    open(SearchScreen, '/search');
    sessionStorage.clear();
    localStorage.clear();
    holdResponses();

    open(Screen, url);

    expect(text()).toContain(loadedText);
  });

  it('続きまで読み込んだ一覧を残し、裏の更新でも1ページ目に戻さない', async () => {
    open(LikedPostsScreen, '/likes');
    await settle();
    const loaded = shownPosts();
    expect(loaded).toHaveLength(TOTAL);
    open(NotificationsScreen, '/notifications');
    await settle();

    holdResponses();
    open(LikedPostsScreen, '/likes');
    expect(shownPosts()).toEqual(loaded);
    await releaseResponses();

    expect(shownPosts()).toEqual(loaded);
  });

  it('読んでいる途中に届いた新着は、先頭に戻ったときに足す', async () => {
    open(LikedPostsScreen, '/likes');
    await settle();
    open(NotificationsScreen, '/notifications');
    overrides = [
      [/^\/api\/v1\/favourites/, (url, init) =>
        url.searchParams.has('max_id')
          ? pageOfStatuses(url, init)
          : [{ ...statusAt(0), id: 'post-900' }, ...(pageOfStatuses(url, init) as Status[]).slice(0, -1)]],
      ...overrides,
    ];
    open(LikedPostsScreen, '/likes');
    scrollTo(800);
    await settle();
    expect(shownPosts()[0]).toBe('post-0');

    scrollTo(0);
    await settle(2);

    expect(shownPosts().slice(0, 2)).toEqual(['post-900', 'post-0']);
  });

  it('ほかの画面でのいいねとブックマークを、応答を待たずに反映する', async () => {
    open(HomeScreen, '/');
    await settle();
    open(LikedPostsScreen, '/likes');
    await settle();
    actionOf('post-2', 'like').click();
    await settle(2);
    document.querySelector<HTMLElement>('[data-kbd-post="post-2"] button[aria-label="ブックマーク"]')!.click();
    await settle(2);

    holdResponses();
    open(HomeScreen, '/');

    expect(actionOf('post-2', 'like').getAttribute('aria-label')).toBe('いいねを取り消す（1件）');
    expect(document.querySelector('[data-kbd-post="post-2"] button[aria-label="ブックマークを外す"]')).not.toBeNull();
  });

  it('いいねの応答が画面を離れた後に届いても、離れた画面に反映する', async () => {
    open(LikedPostsScreen, '/likes');
    await settle();
    holdResponses();
    actionOf('post-2', 'like').click();
    open(NotificationsScreen, '/notifications');
    await releaseResponses();

    holdResponses();
    open(LikedPostsScreen, '/likes');

    expect(actionOf('post-2', 'like').getAttribute('aria-label')).toBe('いいねを取り消す（1件）');
  });

  it('いいねが失敗したら、保存した画面の表示も元に戻す', async () => {
    open(HomeScreen, '/');
    await settle();
    open(LikedPostsScreen, '/likes');
    await settle();
    overrides = [[/favourite$/, () => {
      throw new TypeError('Failed to fetch');
    }], ...overrides];
    actionOf('post-2', 'like').click();
    await settle();

    holdResponses();
    open(HomeScreen, '/');

    expect(actionOf('post-2', 'like').getAttribute('aria-label')).toBe('いいね');
  });

  it('裏の更新の間にいいねしても、古い応答で表示を戻さない', async () => {
    open(LikedPostsScreen, '/likes');
    await settle();
    open(NotificationsScreen, '/notifications');
    await settle();
    holdResponses();
    open(LikedPostsScreen, '/likes');
    await settle(2);
    const refresh = held!.splice(0);
    actionOf('post-2', 'like').click();
    await settle(2);

    refresh.forEach((release) => release());
    await settle(2);

    expect(actionOf('post-2', 'like').getAttribute('aria-label')).toBe('いいねを取り消す（1件）');
  });

  it('裏の更新を待つ間にホームを離れても、ほかの画面でのいいねを古い一覧で戻さない', async () => {
    open(LikedPostsScreen, '/likes');
    await settle();
    open(HomeScreen, '/');
    await settle();
    open(NotificationsScreen, '/notifications');
    await settle();
    holdResponses();
    open(HomeScreen, '/');
    await settle(2);
    const refresh = held!.splice(0);
    open(LikedPostsScreen, '/likes');
    await settle(2);
    held!.splice(0);
    actionOf('post-2', 'like').click();
    await settle(2);

    refresh.forEach((release) => release());
    await settle();
    open(HomeScreen, '/');

    expect(actionOf('post-2', 'like').getAttribute('aria-label')).toBe('いいねを取り消す（1件）');
  });

  it('最初の読み込みを待つ間にホームを離れても、ほかの画面でのいいねを反映する', async () => {
    open(LikedPostsScreen, '/likes');
    await settle();
    holdResponses();
    open(HomeScreen, '/');
    await settle(2);
    const firstPage = held!.splice(0);
    open(LikedPostsScreen, '/likes');
    await settle(2);
    held!.splice(0);
    actionOf('post-2', 'like').click();
    await settle(2);

    firstPage.forEach((release) => release());
    await settle();
    open(HomeScreen, '/');

    expect(actionOf('post-2', 'like').getAttribute('aria-label')).toBe('いいねを取り消す（1件）');
  });

  it('リポストを取り消した直後にリポストし直しても、新しいリポストの行を出す', async () => {
    const ownRepost: Status = { ...statusAt(2), id: 'repost-1', reblog: { ...statusAt(2), reblogged: true } };
    let newer: readonly Status[] = [];
    overrides = [
      [/^\/api\/v1\/statuses\/[^/]+\/unreblog$/, (url) => changed(url, { reblogged: false })],
      [/^\/api\/v1\/statuses\/[^/]+\/reblog$/, () => {
        newer = [ownRepost];
        return ownRepost;
      }],
      [
        /^\/api\/v1\/timelines\/home/,
        (url, init) =>
          url.searchParams.has('since_id')
            ? newer
            : (pageOfStatuses(url, init) as Status[]).map((status) =>
              status.id === 'post-2' ? { ...status, reblogged: true } : status
            ),
      ],
      ...overrides,
    ];
    open(HomeScreen, '/');
    await settle();
    actionOf('post-2', 'repost').click();
    await settle();

    actionOf('post-2', 'repost').click();
    await settle();

    expect(document.querySelector('[data-item-key="repost-1"]')).not.toBeNull();
  });

  it.each<readonly [string, FC<ScreenProps>, string, FC<ScreenProps>, string]>([
    ['/remote-users/account-2', RemoteUserScreen, '/federated', FederatedTimelineScreen, '本文3。'],
    [
      '/bluesky/profile/carol.bsky.social',
      BlueskyProfileScreen,
      '/likes?source=bluesky',
      LikedPostsScreen,
      'Bluesky の本文',
    ],
  ])('%s でミュートした直後に解除したら、その人の投稿を出す', async (url, Profile, listUrl, List, postText) => {
    overrides = [
      [/\/accounts\/account-2\/mute$/, () => ({ id: 'account-2', muting: true })],
      [/\/accounts\/account-2\/unmute$/, () => ({ id: 'account-2', muting: false })],
      [/\/bluesky\/mutes$/, (_url, init) => ({ muted: init?.method === 'POST' })],
      [/^\/api\/iori\/v1\/bluesky\/liked-posts/, () => ({ items: [blueskyItem], cursor: null })],
      ...overrides,
    ];
    const choose = async (label: string) => {
      document.querySelector<HTMLElement>('button[aria-haspopup="menu"]')!.click();
      await settle();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === label)!
        .click();
      await settle();
    };
    open(Profile, url);
    await settle();
    await choose('ミュート');

    await choose('ミュート解除');
    open(List, listUrl);
    await settle();

    expect(text()).toContain(postText);
  });

  it('300件を超えて読み進めたホームでも、読んでいた投稿から始める', async () => {
    pageSize = 80;
    overrides = [[/^\/api\/v1\/timelines\/home/, statusPages(320)], ...overrides];
    placeRowsEvery100px();
    open(HomeScreen, '/');
    await settle(100);
    expect(shownPosts()).toHaveLength(320);
    const readingId = shownPosts()[310];
    scrollTo(310 * 100 + 30);
    await settle(2);
    open(NotificationsScreen, '/notifications');
    await settle();
    localStorage.clear();

    holdResponses();
    open(HomeScreen, '/');

    expect(shownPosts()).toContain(readingId);
  });

  it('ホームの更新の応答が離れた後に届いても、戻ったときに新着を知らせる', async () => {
    placeRowsEvery100px();
    open(HomeScreen, '/');
    await settle();
    scrollTo(530);
    await settle();
    open(NotificationsScreen, '/notifications');
    await settle();
    overrides = [
      [
        /^\/api\/v1\/timelines\/home/,
        (url, init) =>
          url.searchParams.get('since_id') === 'post-0'
            ? [{ ...statusAt(-1), id: 'post-900' }]
            : pageOfStatuses(url, init),
      ],
      ...overrides,
    ];
    holdResponses();
    open(HomeScreen, '/');
    await settle(2);
    open(NotificationsScreen, '/notifications');
    await releaseResponses();

    open(HomeScreen, '/');
    await settle();

    expect(newItemsButton()).toEqual(['1件の新しい投稿']);
  });

  it('ホームの続きを待つ間に離れても、切り詰めた一覧に離れた位置の続きを足さない', async () => {
    const wait = gate();
    const pages = statusPages(400);
    let isWaiting = false;
    overrides = [
      [/^\/api\/v1\/timelines\/home/, async (url, init) => {
        if (url.searchParams.get('max_id') === 'post-359') {
          isWaiting = true;
          await wait.opened;
        }
        return pages(url, init);
      }],
      ...overrides,
    ];
    open(HomeScreen, '/');
    await settle(400);
    expect(isWaiting).toBe(true);
    open(NotificationsScreen, '/notifications');
    await settle();

    wait.open();
    await settle();
    open(HomeScreen, '/');
    await settle(400);

    expect(shownPosts()).toEqual(Array.from({ length: 400 }, (_, index) => `post-${index}`));
  });

  it('続きを待つ間に一覧が置き換わっても、間を抜かずに続きを読み込む', async () => {
    const itemsFrom = (prefix: string) =>
      Array.from({ length: PAGE_SIZE }, (_, index) => ({
        ...blueskyItem,
        feedItemId: `${prefix}-${index}`,
        uri: `at://did:plc:author/app.bsky.feed.post/${prefix}-${index}`,
        text: `${prefix}の${index}件目。`,
      }));
    const likedPosts = (page: (cursor: string | null) => unknown): Override => [
      /^\/api\/iori\/v1\/bluesky\/liked-posts/,
      (url) => page(url.searchParams.get('cursor')),
    ];
    const base = overrides;
    overrides = [
      likedPosts((cursor) => cursor === null ? { items: itemsFrom('前'), cursor: 'after-前' } : never()),
      ...base,
    ];
    open(LikedPostsScreen, '/likes?source=bluesky');
    await settle();
    open(NotificationsScreen, '/notifications');
    await settle();
    const refresh = gate();
    const stale = gate();
    overrides = [
      likedPosts(async (cursor) => {
        if (cursor === 'after-新') return { items: itemsFrom('続'), cursor: null };
        await (cursor === null ? refresh : stale).opened;
        return cursor === null
          ? { items: itemsFrom('新'), cursor: 'after-新' }
          : { items: itemsFrom('古'), cursor: 'after-古' };
      }),
      ...base,
    ];

    open(LikedPostsScreen, '/likes?source=bluesky');
    await settle();
    refresh.open();
    await settle();
    stale.open();
    await settle();

    const shown = [...text()!.matchAll(/([新続古])の\d+件目。/g)].map(([, prefix]) => prefix);
    expect(shown.join('')).toBe('新'.repeat(PAGE_SIZE) + '続'.repeat(PAGE_SIZE));
  });

  it('通知を読んでいる途中の新着は、知らせるだけにして既読にせず、表示したときに既読にする', async () => {
    const notificationAt = (index: number): Notification => ({
      ...notification,
      id: `notification-${index}`,
      type: 'follow',
      status: undefined,
    } as unknown as Notification);
    const saved: string[] = [];
    let newest = 10;
    overrides = [
      [/^\/api\/v1\/markers/, (_url, init) => {
        saved.push(JSON.parse(String(init?.body)).notifications.last_read_id);
        return {};
      }],
      [
        /^\/api\/v1\/notifications$/,
        () => Array.from({ length: newest }, (_, index) => notificationAt(newest - index)),
      ],
      ...overrides,
    ];
    open(NotificationsScreen, '/notifications');
    await settle();
    expect(saved).toEqual(['notification-10']);
    open(LikedPostsScreen, '/likes');
    await settle();
    newest = 12;
    open(NotificationsScreen, '/notifications');
    scrollTo(800);
    await settle();
    expect(saved).toEqual(['notification-10']);
    expect(newItemsButton()).toEqual(['2件の新しい通知']);

    vi.stubGlobal('scrollTo', () => scrollTo(0));
    document.querySelector<HTMLElement>('button[data-kbd-top-bar]')!.click();
    await settle();

    expect(saved).toEqual(['notification-10', 'notification-12']);
    expect(newItemsButton()).toEqual([]);
    expect(document.querySelector('[data-kbd-item]')?.getAttribute('data-kbd-item')).toBe('notification-12');
  });

  const followAt = (index: number): Notification => ({
    ...notification,
    id: `notification-${index}`,
    type: 'follow',
    status: undefined,
  } as unknown as Notification);
  const unreadLabels = () =>
    [...document.querySelectorAll('[data-kbd-item]')].filter((item) => item.textContent?.includes('未読')).map((item) =>
      item.getAttribute('data-kbd-item')
    );

  it('通知の応答が画面を離れた後に届いても、既読にせず、戻ったときに未読として出す', async () => {
    const saved: string[] = [];
    let newest = 3;
    let unread = 0;
    overrides = [
      [/^\/api\/v1\/markers/, (_url, init) => {
        saved.push(JSON.parse(String(init?.body)).notifications.last_read_id);
        return {};
      }],
      [/^\/api\/v1\/notifications\/unread_count/, () => ({ count: unread })],
      [/^\/api\/v1\/notifications$/, () => Array.from({ length: newest }, (_, index) => followAt(newest - index))],
      ...overrides,
    ];
    open(NotificationsScreen, '/notifications');
    await settle();
    open(LikedPostsScreen, '/likes');
    await settle();
    newest = 4;
    unread = 1;
    holdResponses();
    open(NotificationsScreen, '/notifications');
    await settle(2);
    open(LikedPostsScreen, '/likes');
    await releaseResponses();
    expect(saved).toEqual(['notification-3']);

    holdResponses();
    open(NotificationsScreen, '/notifications');

    expect(unreadLabels()).toEqual(['notification-4']);
  });

  it.each<readonly [string, FC<ScreenProps>, RegExp, string]>([
    ['/likes', LikedPostsScreen, /^\/api\/v1\/favourites/, '本文0。'],
    ['/federated', FederatedTimelineScreen, /^\/api\/v1\/timelines\/public/, '本文0。'],
    ['/feeds', BlueskyFeedsScreen, /^\/api\/iori\/v1\/bluesky\/feeds\/posts/, 'b1の本文。'],
  ])('%s の更新の応答が離れた後に届いたら、離れた時点の位置で新着の扱いを決める', async (url, Screen, api, first) => {
    const pages = (isNew: boolean): Override => [
      api,
      (requested, init) => {
        if (url === '/feeds') {
          const ids = isNew ? ['b2', 'b1'] : ['b1'];
          return {
            items: ids.map((id) => ({ ...blueskyItem, feedItemId: id, uri: id, text: `${id}の本文。` })),
            cursor: null,
          };
        }
        const page = pageOfStatuses(requested, init) as Status[];
        return isNew && !requested.searchParams.has('max_id')
          ? [{ ...statusAt(900), id: 'post-900' }, ...page.slice(0, -1)]
          : page;
      },
    ];
    const base = overrides;
    overrides = [pages(false), ...base];
    open(Screen, url);
    await settle();
    open(NotificationsScreen, '/notifications');
    await settle();
    overrides = [pages(true), ...base];
    holdResponses();
    open(Screen, url);
    scrollTo(800);
    await settle(2);
    open(NotificationsScreen, '/notifications');
    scrollTo(0);
    await releaseResponses();

    holdResponses();
    open(Screen, url);
    scrollTo(800);

    expect(document.querySelector('[data-kbd-item]')?.textContent).toContain(first);
  });

  it('連合タイムラインを保存した一覧から始めたら、リレーの一覧を待たずに続きを読み込む', async () => {
    const base = overrides;
    overrides = [
      [
        /^\/api\/v1\/timelines\/public/,
        (url, init) => url.searchParams.has('max_id') ? never() : pageOfStatuses(url, init),
      ],
      ...base,
    ];
    open(FederatedTimelineScreen, '/federated');
    await settle();
    expect(shownPosts()).toHaveLength(PAGE_SIZE);
    open(NotificationsScreen, '/notifications');
    await settle();
    overrides = [[/^\/api\/iori\/v1\/relays/, never], ...base];

    open(FederatedTimelineScreen, '/federated');
    await settle();

    expect(shownPosts()).toHaveLength(TOTAL);
  });

  it.each<readonly [string, FC<ScreenProps>, RegExp]>([
    ['/likes', LikedPostsScreen, /^\/api\/v1\/favourites/],
    ['/bookmarks', BookmarksScreen, /^\/api\/v1\/bookmarks/],
    ['/federated', FederatedTimelineScreen, /^\/api\/v1\/timelines\/public/],
  ])('%s を読んでいる途中に届いた新着を知らせ、押すと表示する', async (url, Screen, api) => {
    open(Screen, url);
    await settle();
    open(NotificationsScreen, '/notifications');
    overrides = [
      [api, (requested, init) =>
        requested.searchParams.has('max_id')
          ? pageOfStatuses(requested, init)
          : [{ ...statusAt(0), id: 'post-900' }, ...(pageOfStatuses(requested, init) as Status[]).slice(0, -1)]],
      ...overrides,
    ];
    open(Screen, url);
    scrollTo(800);
    await settle();
    expect(newItemsButton()).toEqual(['1件の新しい投稿']);

    vi.stubGlobal('scrollTo', () => scrollTo(0));
    document.querySelector<HTMLElement>('button[data-kbd-top-bar]')!.click();
    await settle();

    expect(shownPosts()[0]).toBe('post-900');
    expect(newItemsButton()).toEqual([]);
  });

  it.each<readonly [string, FC<ScreenProps>, string]>([
    ['/likes?source=bluesky', LikedPostsScreen, 'liked-posts'],
    ['/bookmarks?source=bluesky', BookmarksScreen, 'bookmarks'],
    ['/feeds', BlueskyFeedsScreen, 'feeds/posts'],
  ])('Bluesky の %s を読んでいる途中に届いた新着も知らせる', async (url, Screen, api) => {
    const respondWith = (...ids: readonly string[]): Override => [
      new RegExp(`^/api/iori/v1/bluesky/${api}`),
      () => ({ items: ids.map((feedItemId) => ({ ...blueskyItem, feedItemId })), cursor: null }),
    ];
    const base = overrides;
    overrides = [respondWith('b1'), ...base];
    open(Screen, url);
    await settle();
    open(NotificationsScreen, '/notifications');
    await settle();
    overrides = [respondWith('b2', 'b1'), ...base];

    open(Screen, url);
    scrollTo(800);
    await settle();

    expect(newItemsButton()).toEqual(['1件の新しい投稿']);
  });

  it.each<readonly [string, FC<ScreenProps>, RegExp, number]>([
    // 1回目はホームの読み込みに使う。失敗すると公開タイムラインに替わり、もう一度確認する
    ['/', HomeScreen, /verify_credentials/, 2],
    ['/federated', FederatedTimelineScreen, /^\/api\/iori\/v1\/relays/, 1],
  ])('%s の公開タイムラインは、一覧を出す前に続きを取得しない', async (url, Screen, api, waitedCall) => {
    const failed = () => {
      throw new TypeError('Failed to fetch');
    };
    const wait = gate();
    let calls = 0;
    let pages = 0;
    overrides = [
      [/^\/api\/v1\/timelines\/public/, (requested, init) => {
        pages += 1;
        return pageOfStatuses(requested, init);
      }],
      [/^\/api\/v1\/timelines\/home/, failed],
      [api, async () => {
        calls += 1;
        if (calls === waitedCall) await wait.opened;
        return failed();
      }],
      ...overrides,
    ];
    open(Screen, url);
    await settle();
    expect(pages).toBe(1);

    wait.open();
    await settle();

    expect(shownPosts()).toHaveLength(TOTAL);
  });

  it('投稿の下書きを、注意書きと公開範囲と一緒に残す', async () => {
    open(HomeScreen, '/');
    await settle();
    const editor = () => document.querySelector<HTMLTextAreaElement>('#post textarea')!;
    const visibility = () => document.querySelector<HTMLSelectElement>('#post select[name="visibility"]')!;
    editor().value = '書きかけ';
    editor().dispatchEvent(new Event('input', { bubbles: true }));
    visibility().value = 'unlisted';
    visibility().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(visibility().value).toBe('unlisted');
    open(NotificationsScreen, '/notifications');
    await settle();

    open(HomeScreen, '/');
    await settle();

    expect(editor().value).toBe('書きかけ');
    expect(visibility().value).toBe('unlisted');
  });

  describe('投稿の送信中に画面を離れたとき', () => {
    const editor = () => document.querySelector<HTMLTextAreaElement>('#post textarea')!;
    const submitAndLeave = async (respondToPost: () => unknown) => {
      const wait = gate();
      overrides = [
        [/^\/api\/v1\/statuses$/, async () => {
          await wait.opened;
          return respondToPost();
        }],
        ...overrides,
      ];
      open(HomeScreen, '/');
      await settle();
      editor().value = '送る本文';
      editor().dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      document.querySelector('#post')!.dispatchEvent(
        new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }),
      );
      await settle(2);
      open(NotificationsScreen, '/notifications');
      await settle();
      return wait;
    };

    it('送り終える前に戻っても、送った本文を下書きに残さない', async () => {
      const wait = await submitAndLeave(() => ({ ...statusAt(0), id: 'post-900' }));
      open(HomeScreen, '/');
      await settle();
      expect(editor().value).toBe('送る本文');

      wait.open();
      await settle();

      expect(editor().value).toBe('');
    });

    it('失敗したら、下書きを残す', async () => {
      const wait = await submitAndLeave(() => {
        throw new TypeError('Failed to fetch');
      });
      wait.open();
      await settle(2);

      open(HomeScreen, '/');
      expect(editor().value).toBe('送る本文');
    });
  });

  it('検索の語と結果を残し、検索し直さない', async () => {
    const searches = vi.fn((_url: URL) => ({
      statuses: [statusAt(7)],
      terms: { original: ['猫'], expanded: [] },
      dropped_original: [],
      expansion: 'ok',
    }));
    overrides = [[/^\/api\/iori\/v1\/search/, searches], ...overrides];
    open(SearchScreen, '/search');
    await settle();
    const input = () => document.querySelector<HTMLInputElement>('input[type="search"]')!;
    input().value = '猫';
    input().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    document.querySelector('form')!.dispatchEvent(
      new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }),
    );
    await settle();
    expect(text()).toContain('本文7。');
    open(NotificationsScreen, '/notifications');
    await settle();

    open(SearchScreen, '/search');
    await settle();

    expect(input().value).toBe('猫');
    expect(text()).toContain('本文7。');
    expect(searches).toHaveBeenCalledTimes(1);
  });

  it('相手のサーバーの投稿を取り込む前に検索から離れて戻ると、取り込みをやり直す', async () => {
    const wait = gate();
    const resolves = vi.fn(async () => {
      if (resolves.mock.calls.length === 1) await wait.opened;
      return { statuses: [statusAt(7)] };
    });
    overrides = [
      [
        /^\/api\/iori\/v1\/search/,
        () => ({
          statuses: [],
          terms: { original: ['x'], expanded: [] },
          dropped_original: [],
          expansion: 'ok',
        }),
      ],
      [/^\/api\/v2\/search/, resolves],
      ...overrides,
    ];
    open(SearchScreen, '/search');
    await settle();
    const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'https://remote.example/@bob/7';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    document.querySelector('form')!.dispatchEvent(
      new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }),
    );
    await settle();
    expect(text()).toContain('相手のサーバーから投稿を読み込んでいます');
    open(NotificationsScreen, '/notifications');
    await settle();

    open(SearchScreen, '/search');
    await settle();
    expect(text()).toContain('本文7。');
    open(NotificationsScreen, '/notifications');
    open(SearchScreen, '/search');
    await settle();

    expect(resolves).toHaveBeenCalledTimes(2);
  });

  it('ログアウトを送信したら、残した画面を捨てる', async () => {
    open(HomeScreen, '/');
    await settle();
    open(SettingsScreen, '/settings/account');
    await settle();
    expect(localStorage.length).toBeGreaterThan(0);
    const form = document.querySelector<HTMLFormElement>('form[action="/auth/sign-out"]')!;
    form.addEventListener('submit', (event) => event.preventDefault());
    form.dispatchEvent(new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }));

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    holdResponses();
    open(HomeScreen, '/');
    expect(shownPosts()).toEqual([]);
  });
});
