// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { respondToScreen } from '../../testing/screenApi.ts';
import { SELECTED_ATTRIBUTE } from '../keyboard/attributes.ts';
import type { Screen } from './screenModules.ts';
import { screenStore } from './screenStore.ts';

const PUBLIC_API =
  /^\/api\/(v1\/(timelines\/public|statuses\/[^/]+(\/context)?$|accounts\/(lookup|[^/]+$|[^/]+\/(statuses|followers|following)))|iori\/v1\/(articles|instance-settings))/;
const SIGNED_IN_API = /^\/api\/v1\/accounts\/(verify_credentials|relationships)/;

const wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const rootText = () => document.getElementById('root')!.textContent;

let signedInCalls: string[];
let isHeld: boolean;
let close: () => void = () => {};

const respond = async (input: RequestInfo | URL): Promise<Response> => {
  const { pathname } = new URL(String(input), 'https://iori.test');
  if (isHeld) return new Promise(() => {});
  if (PUBLIC_API.test(pathname) && !SIGNED_IN_API.test(pathname)) return respondToScreen(input);
  signedInCalls.push(pathname);
  return Response.json({ error: 'Unauthorized' }, { status: 401 });
};

const mount = (Screen: Screen, path: string) => {
  window.history.replaceState(null, '', path);
  const root = createRoot(document.getElementById('root')!);
  root.render(createElement(Screen as never, { key: path, pathname: path }) as never);
  close = () => root.unmount();
  return () => flushSync(() => root.render(createElement('p', { key: 'next' }, '次の画面') as never));
};

const screens: readonly (readonly [string, () => Promise<Screen>, string])[] = [
  ['/', async () => (await import('../pages/home.tsx')).HomeScreen, 'Fediverse の本文'],
  ['/articles', async () => (await import('../pages/articles.tsx')).ArticlesScreen, '記事の題名'],
  ['/articles/article-1', async () => (await import('../pages/articleDetail.tsx')).ArticleDetailScreen, '記事の題名'],
  ['/posts/post-1', async () => (await import('../pages/localPost.tsx')).LocalPostScreen, 'Fediverse の本文'],
  ['/users/alice', async () => (await import('../pages/localUser.tsx')).LocalUserScreen, 'リモートフォロー'],
  ['/remote-users/account-2', async () => (await import('../pages/remoteUser.tsx')).RemoteUserScreen, 'ログインして'],
  ['/about', async () => (await import('../pages/about.tsx')).AboutScreen, 'サイトの説明'],
  ['/search', async () => (await import('../pages/search.tsx')).SearchScreen, '検索'],
  ['/likes', async () => (await import('../pages/likedPosts.tsx')).LikedPostsScreen, 'いいねした投稿'],
  ['/notifications', async () => (await import('../pages/notifications.tsx')).NotificationsScreen, '通知'],
];

describe('未ログインの画面', () => {
  beforeEach(() => {
    signedInCalls = [];
    isHeld = false;
    screenStore.clear();
    document.body.innerHTML = '<main><div id="root" data-is-logged-in="false" data-user-id=""></div></main>';
    vi.stubGlobal('fetch', respond);
    vi.stubGlobal('scrollTo', () => {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
  });

  afterEach(async () => {
    close();
    await wait(20);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(screens)('%s は、ログイン用の API を呼ばずに表示する', async (path, load, loadedText) => {
    mount(await load(), path);
    await wait();

    expect(rootText()).toContain(loadedText);
    expect(signedInCalls).toEqual([]);
  });

  it('ホームで j を押すと、投稿を選ぶ', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      { top: 100, bottom: 200, height: 100 } as DOMRect,
    );
    mount(await screens[0]![1](), '/');
    await wait();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', keyCode: 74, bubbles: true, cancelable: true }));

    expect(document.querySelector(`[${SELECTED_ATTRIBUTE}]`)?.textContent).toContain('Fediverse の本文');
  });

  it('ホームへ戻ると、応答を待たずに前の一覧を出す', async () => {
    const [, load] = screens[0]!;
    const Home = await load();
    const leave = mount(Home, '/');
    await wait();
    leave();
    close();

    isHeld = true;
    mount(Home, '/');

    expect(rootText()).toContain('Fediverse の本文');
  });
});
