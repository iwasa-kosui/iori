// @vitest-environment jsdom
import type { FC } from 'hono/jsx';
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { type PageActivity, trackPageActivity } from '../../testing/pageActivity.ts';
import { respondToScreen } from '../../testing/screenApi.ts';
import type { ScreenName } from './routes.ts';
import type { ScreenProps } from './screen.ts';

type Screen = FC<ScreenProps>;
type ScreenCase = Readonly<{ load: () => Promise<Screen>; paths: Readonly<Record<string, string>> }>;

const FRAME_MS = 16;
const ROUNDS = 3;

/** パスごとに、API の応答が画面に出たと分かる文を書く */
const screenCases: Readonly<Record<ScreenName, ScreenCase>> = {
  about: { load: async () => (await import('../pages/about.tsx')).AboutScreen, paths: { '/about': 'サイトの説明' } },
  articleDetail: {
    load: async () => (await import('../pages/articleDetail.tsx')).ArticleDetailScreen,
    paths: { '/articles/article-1': 'Fediverse の本文', '/users/alice/articles/article-1': '記事の題名' },
  },
  articles: {
    load: async () => (await import('../pages/articles.tsx')).ArticlesScreen,
    paths: { '/articles': '記事の題名' },
  },
  blueskyFeeds: {
    load: async () => (await import('../pages/blueskyFeeds.tsx')).BlueskyFeedsScreen,
    paths: { '/feeds': 'Bluesky の本文' },
  },
  blueskyPost: {
    load: async () => (await import('../pages/blueskyPost.tsx')).BlueskyPostScreen,
    paths: { '/bluesky/profile/did:plc:author/post/3kabc': 'Bluesky の本文' },
  },
  blueskyProfile: {
    load: async () => (await import('../pages/blueskyProfile.tsx')).BlueskyProfileScreen,
    paths: { '/bluesky/profile/carol.bsky.social': 'Bluesky の本文' },
  },
  bookmarks: {
    load: async () => (await import('../pages/bookmarks.tsx')).BookmarksScreen,
    paths: { '/bookmarks': 'Fediverse の本文' },
  },
  federatedTimeline: {
    load: async () => (await import('../pages/federatedTimeline.tsx')).FederatedTimelineScreen,
    paths: { '/federated': 'Fediverse の本文' },
  },
  follow: { load: async () => (await import('../pages/follow.tsx')).FollowScreen, paths: { '/follow': 'ハンドル' } },
  home: { load: async () => (await import('../pages/home.tsx')).HomeScreen, paths: { '/': 'Bluesky の本文' } },
  likedPosts: {
    load: async () => (await import('../pages/likedPosts.tsx')).LikedPostsScreen,
    paths: { '/likes': 'Fediverse の本文' },
  },
  localPost: {
    load: async () => (await import('../pages/localPost.tsx')).LocalPostScreen,
    paths: { '/posts/post-1': 'Fediverse の本文', '/users/alice/posts/post-1': 'Fediverse の本文' },
  },
  localUser: {
    load: async () => (await import('../pages/localUser.tsx')).LocalUserScreen,
    paths: { '/users/alice': 'Fediverse の本文' },
  },
  messages: {
    load: async () => (await import('../pages/messages.tsx')).MessagesScreen,
    paths: {
      '/messages': 'ボブ',
      '/messages/convo-1': 'Bluesky の会話',
      '/messages/fediverse/key-1': 'Fediverse の本文',
    },
  },
  notifications: {
    load: async () => (await import('../pages/notifications.tsx')).NotificationsScreen,
    paths: { '/notifications': 'ボブ' },
  },
  remoteUser: {
    load: async () => (await import('../pages/remoteUser.tsx')).RemoteUserScreen,
    paths: { '/remote-users/account-2': 'Fediverse の本文' },
  },
  search: { load: async () => (await import('../pages/search.tsx')).SearchScreen, paths: { '/search': '検索' } },
  settings: {
    load: async () => (await import('../pages/settings.tsx')).SettingsScreen,
    paths: {
      '/settings': 'アリス',
      '/settings/profile': 'アリス',
      '/settings/account': 'carol.bsky.social',
      '/settings/posting': '公開',
      '/settings/my-plugins': 'プラグイン',
      '/settings/site': 'テスト',
      '/settings/users': '招待',
      '/settings/federation': 'リレー',
      '/settings/plugins': 'プラグイン',
    },
  },
  signIn: { load: async () => (await import('../pages/signIn.tsx')).SignInScreen, paths: { '/sign-in': 'ログイン' } },
  signUp: {
    load: async () => (await import('../pages/signUp.tsx')).SignUpScreen,
    paths: { '/sign-up': 'アカウント登録' },
  },
};

const cases = (Object.keys(screenCases) as ScreenName[]).flatMap((name) =>
  Object.entries(screenCases[name].paths).map(([path, loadedText]) => ({ name, path, loadedText }))
);

let activity: PageActivity;
let activityAfterImport: readonly string[];
let screens: ReadonlyMap<ScreenName, Screen>;
let held: Array<() => void> | undefined;
let close: () => void = () => {};
const fetched = vi.fn();

const respond = (input: RequestInfo | URL): Promise<Response> => {
  fetched(String(input));
  const hold = held;
  if (hold === undefined) return Promise.resolve(respondToScreen(input));
  return new Promise((resolve) => hold.push(() => resolve(respondToScreen(input))));
};

const settle = () => vi.advanceTimersByTimeAsync(FRAME_MS * 5);

const mount = (name: ScreenName, path: string) => {
  window.history.replaceState(null, '', path);
  const root = createRoot(document.getElementById('root')!);
  root.render(createElement(screens.get(name) as never, { key: path, pathname: path }) as never);
  close = () => root.unmount();
  return {
    leave: () => flushSync(() => root.render(createElement('p', { key: 'next' }, '次の画面') as never)),
  };
};

const touch = (type: string, point: Readonly<{ clientX: number; clientY: number }>): Event =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: [point], changedTouches: [point] });

// hono の form は、利用者の操作でない submit では detail を読む
const submitForm = () =>
  document.querySelector('form')!.dispatchEvent(
    new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }),
  );

const rootText = () => document.getElementById('root')!.textContent;

describe('画面の本体', () => {
  beforeAll(async () => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    document.body.innerHTML = '<main><div id="root" data-is-logged-in="true" data-user-id="user-1"></div></main>';
    activity = trackPageActivity();
    vi.stubGlobal('fetch', respond);
    vi.stubGlobal('scrollTo', () => {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    screens = new Map(
      await Promise.all(
        (Object.keys(screenCases) as ScreenName[]).map(async (name) => [name, await screenCases[name].load()] as const),
      ),
    );
    activityAfterImport = activity.list();
  });

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    held = undefined;
    fetched.mockClear();
  });

  afterEach(async () => {
    close();
    close = () => {};
    await settle();
  });

  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('読み込んだだけでは、描画も通信もしない', () => {
    expect(rootText()).toBe('');
    expect(fetched).not.toHaveBeenCalled();
    // いいねなどの未送信の操作は画面をまたいで残し、文書を離れるときにまとめて送る
    expect(new Set(activityAfterImport)).toEqual(new Set(['listener:pagehide']));
  });

  it.each(cases)(
    '$path の表示と取り外しを繰り返しても、listener、observer、timer が残らない',
    async ({ name, path, loadedText }) => {
      for (let round = 0; round < ROUNDS; round++) {
        const screen = mount(name, path);
        await settle();
        expect(rootText()).toContain(loadedText);

        screen.leave();
        await settle();

        expect(rootText()).toBe('次の画面');
        expect(activity.list()).toEqual(activityAfterImport);
        close();
        await settle();
      }
    },
  );

  it.each(cases)('$path を外した後に応答が届いても、画面は現れず、何も残らない', async ({ name, path }) => {
    const waiting: Array<() => void> = [];
    held = waiting;
    const screen = mount(name, path);
    await settle();
    screen.leave();
    while (waiting.length > 0) {
      waiting.splice(0).forEach((release) => release());
      await settle();
    }

    expect(rootText()).toBe('次の画面');
    expect(activity.list()).toEqual(activityAfterImport);
  });

  it.each(cases)('$path を次のフレームより前に外すと、通信を始めない', async ({ name, path }) => {
    const screen = mount(name, path);
    screen.leave();
    await settle();

    expect(fetched).not.toHaveBeenCalled();
    expect(activity.list()).toEqual(activityAfterImport);
  });

  it('いいねの印が出ている間に外しても、timer が残らない', async () => {
    const screen = mount('localPost', '/posts/post-1');
    await settle();
    const card = document.querySelector('[data-kbd-item]')!;
    card.dispatchEvent(touch('touchstart', { clientX: 0, clientY: 0 }));
    card.dispatchEvent(touch('touchend', { clientX: 200, clientY: 0 }));
    await settle();
    expect(activity.list()).toContain('timer');

    screen.leave();
    await settle();

    expect(activity.list()).toEqual(activityAfterImport);
  });

  it('引っ張って更新の応答を待つ間に外しても、timer が残らない', async () => {
    const screen = mount('home', '/');
    await settle();
    const waiting: Array<() => void> = [];
    held = waiting;
    window.dispatchEvent(touch('touchstart', { clientX: 0, clientY: 0 }));
    window.dispatchEvent(touch('touchmove', { clientX: 0, clientY: 400 }));
    window.dispatchEvent(touch('touchend', { clientX: 0, clientY: 400 }));
    await settle();
    expect(waiting).not.toHaveLength(0);

    screen.leave();
    while (waiting.length > 0) {
      waiting.splice(0).forEach((release) => release());
      await settle();
    }

    expect(activity.list()).toEqual(activityAfterImport);
  });

  it.each([['表示中なら、そのフィードの URL へ移る', false], ['外した後なら、次の画面の URL を変えない', true]])(
    'フィードの URL を開く応答が届いたとき、%s',
    async (_, leavesFirst) => {
      const screen = mount('blueskyFeeds', '/feeds');
      await settle();
      const input = document.querySelector<HTMLInputElement>('input[type="url"]')!;
      input.value = 'https://bsky.app/profile/carol.bsky.social/feed/two';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      const waiting: Array<() => void> = [];
      held = waiting;
      submitForm();
      await settle();
      expect(waiting).not.toHaveLength(0);
      if (leavesFirst) {
        screen.leave();
        window.history.replaceState(null, '', '/notifications');
      }
      waiting.splice(0).forEach((release) => release());
      await settle();

      expect(window.location.href.includes('generator%2Ftwo')).toBe(!leavesFirst);
      if (leavesFirst) expect(window.location.href).toMatch(/\/notifications$/);
    },
  );

  it.each([['申請の応答の後', false], ['申請の応答の前', true]])(
    'リレーを追加し、%sに外しても、再読み込みの timer が残らない',
    async (_, leavesFirst) => {
      const screen = mount('federatedTimeline', '/federated#add-relay');
      await settle();
      const waiting: Array<() => void> = [];
      held = waiting;
      submitForm();
      await settle();
      expect(waiting).not.toHaveLength(0);
      if (leavesFirst) screen.leave();
      waiting.splice(0).forEach((release) => release());
      await settle();
      expect(activity.list().includes('timer')).toBe(!leavesFirst);

      if (!leavesFirst) screen.leave();
      await settle();

      expect(activity.list()).toEqual(activityAfterImport);
    },
  );
});
