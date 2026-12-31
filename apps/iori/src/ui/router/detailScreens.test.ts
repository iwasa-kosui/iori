// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { blueskyItem, localStatus, notification, remoteAccount, respondToScreen } from '../../testing/screenApi.ts';
import { AboutScreen } from '../pages/about.tsx';
import { ArticleDetailScreen } from '../pages/articleDetail.tsx';
import { BlueskyPostScreen } from '../pages/blueskyPost.tsx';
import { BlueskyProfileScreen } from '../pages/blueskyProfile.tsx';
import { LocalPostScreen } from '../pages/localPost.tsx';
import { LocalUserScreen } from '../pages/localUser.tsx';
import { NotificationsScreen } from '../pages/notifications.tsx';
import { RemoteUserScreen } from '../pages/remoteUser.tsx';
import { knownContent } from './knownContent.ts';
import { publishPostChange } from './postChanges.ts';
import type { Screen } from './screenModules.ts';
import { clearShownData } from './shownData.ts';
import { ScreenPath } from './useScreenState.ts';

const FRAME_MS = 16;
const START = Date.UTC(2026, 0, 2, 12, 0, 0);
const BLUESKY_POST_PATH = '/bluesky/profile/did:plc:author/post/3kabc';

const statusOf = (id: string, values: Partial<Status> = {}): Status => ({
  ...localStatus,
  id,
  content: `<p>${id}の本文。</p>`,
  ...values,
});

type Override = readonly [RegExp, () => unknown];

let overrides: readonly Override[];
let held: Array<() => void> | undefined;
let root: ReturnType<typeof createRoot>;
let visits = 0;

const respond = async (input: RequestInfo | URL): Promise<Response> => {
  const { pathname } = new URL(String(input), 'https://iori.test');
  if (held !== undefined) await new Promise<void>((resolve) => held!.push(resolve));
  const found = overrides.find(([pattern]) => pattern.test(pathname));
  const body = found?.[1]();
  if (body instanceof Response) return body;
  return found === undefined ? respondToScreen(input) : Response.json(body);
};

const settle = (frames = 40) => vi.advanceTimersByTimeAsync(FRAME_MS * frames);

const open = (Screen: Screen, url: string) => {
  window.history.pushState(null, '', url);
  const { pathname } = window.location;
  visits += 1;
  const key = `visit-${visits}`;
  const screen = createElement(Screen as never, { pathname });
  flushSync(() => root.render(createElement(ScreenPath.Provider as never, { key, value: pathname }, screen) as never));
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
const press = (selector: string) => document.querySelector<HTMLElement>(selector)!.click();

describe('詳細の画面', () => {
  beforeEach(() => {
    // 直前の操作の記録が、次のテストの応答に重ならないようにする
    vi.useFakeTimers({ now: START + visits * 60_000 });
    clearShownData();
    sessionStorage.clear();
    document.body.innerHTML = '<main><div id="root" data-is-logged-in="true" data-user-id="user-1"></div></main>';
    document.body.addEventListener('click', (event) => event.preventDefault());
    root = createRoot(document.getElementById('root')!);
    held = undefined;
    overrides = [];
    vi.stubGlobal('fetch', respond);
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    vi.stubGlobal('scrollTo', () => {});
    vi.stubGlobal('scrollBy', () => {});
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

  it.each<readonly [string, Screen, string]>([
    ['/posts/post-1', LocalPostScreen, 'Fediverse の本文'],
    ['/users/alice/posts/post-1', LocalPostScreen, 'Fediverse の本文'],
    ['/users/alice', LocalUserScreen, 'Fediverse の本文'],
    ['/remote-users/account-2', RemoteUserScreen, 'Fediverse の本文'],
    ['/remote-users/account-2?tab=following', RemoteUserScreen, 'ボブ'],
    [BLUESKY_POST_PATH, BlueskyPostScreen, 'Bluesky の本文'],
    ['/bluesky/profile/carol.bsky.social', BlueskyProfileScreen, 'Bluesky の本文'],
    ['/articles/article-1', ArticleDetailScreen, '記事の題名'],
    ['/about', AboutScreen, 'サイトの説明'],
  ])('%s へ戻ると、応答を待たずに前の内容を出す', async (url, Screen, loadedText) => {
    open(Screen, url);
    await settle();
    open(NotificationsScreen, '/notifications');
    sessionStorage.clear();
    holdResponses();

    open(Screen, url);

    expect(text()).toContain(loadedText);
  });

  it('通知で押した投稿は、応答を待たずに本文を出し、届いた返信を足す', async () => {
    overrides = [
      [/^\/api\/v1\/notifications$/, () => [{ ...notification, status: statusOf('post-1') }]],
      [/\/context$/, () => ({ ancestors: [statusOf('parent')], descendants: [statusOf('reply')] })],
      [/^\/api\/v1\/statuses\/post-1$/, () => statusOf('post-1')],
    ];
    open(NotificationsScreen, '/notifications');
    await settle();
    press('[data-kbd-item] a[href$="/posts/post-1"]');
    holdResponses();

    open(LocalPostScreen, '/users/alice/posts/post-1');
    expect(text()).toContain('post-1の本文。');
    expect(text()).not.toContain('replyの本文。');
    await releaseResponses();

    expect(text()).toMatch(/parentの本文。.*post-1の本文。.*replyの本文。/);
  });

  it('先に出した Bluesky の投稿にも、届いた返信を足す', async () => {
    knownContent.rememberBlueskyItem(blueskyItem);
    const reply = { ...blueskyItem, uri: 'at://did:plc:b/app.bsky.feed.post/r', feedItemId: 'r', text: '返信の本文' };
    overrides = [[/\/bluesky\/thread/, () => ({
      ancestors: [],
      post: blueskyItem,
      replies: [{ depth: 1, node: { kind: 'post', item: reply } }],
    })]];
    holdResponses();

    open(BlueskyPostScreen, BLUESKY_POST_PATH);
    expect(text()).toContain('Bluesky の本文');
    await releaseResponses();

    expect(text()).toContain('返信の本文');
  });

  it('一覧にあった投稿が消えていたら、見つからないと伝える', async () => {
    knownContent.rememberStatus(statusOf('gone'));
    overrides = [[/^\/api\/v1\/statuses\/gone/, () => Response.json({ error: 'Record not found' }, { status: 404 })]];
    open(LocalPostScreen, '/posts/gone');
    expect(text()).toContain('goneの本文。');
    await settle();

    expect(text()).toContain('投稿が見つかりません');
    expect(text()).not.toContain('goneの本文。');
  });

  it('返信だけを取得できなければ、投稿を残して伝える', async () => {
    knownContent.rememberStatus(statusOf('post-1'));
    overrides = [[/^\/api\/v1\/statuses\/post-1/, () => Response.json({ error: '混雑' }, { status: 503 })]];
    open(LocalPostScreen, '/posts/post-1');
    await settle();

    expect(text()).toContain('post-1の本文。');
    expect(text()).toContain('返信とスレッドを読み込めませんでした');
  });

  it('先に開いた投稿の応答が後から届いても、今の画面に混ぜない', async () => {
    overrides = [
      [/^\/api\/v1\/statuses\/post-a$/, () => statusOf('post-a')],
      [/^\/api\/v1\/statuses\/post-b$/, () => statusOf('post-b')],
    ];
    holdResponses();
    open(LocalPostScreen, '/posts/post-a');
    await settle(2);
    const late = held!.splice(0);
    open(LocalPostScreen, '/posts/post-b');
    await settle(2);
    await releaseResponses();
    late.forEach((release) => release());
    await settle();

    expect(text()).toContain('post-bの本文。');
    expect(text()).not.toContain('post-aの本文。');

    holdResponses();
    open(LocalPostScreen, '/posts/post-a');
    expect(text()).toContain('post-aの本文。');
  });

  it('一覧で押した相手の名前を、プロフィールの応答の前に出す', async () => {
    knownContent.rememberAccount(remoteAccount);
    holdResponses();

    open(RemoteUserScreen, '/remote-users/account-2');

    expect(document.querySelector('h1')?.textContent).toBe('ボブ');
    expect(document.querySelector('[data-placeholder]')).not.toBeNull();
  });

  it('ミュートした相手のプロフィールには、その相手の投稿を残す', async () => {
    overrides = [[/\/accounts\/account-2\/statuses/, () => [statusOf('post-9', { account: remoteAccount })]]];
    open(RemoteUserScreen, '/remote-users/account-2');
    await settle();

    publishPostChange({ kind: 'accountHidden', accountId: 'account-2', by: 'mute' });
    await settle(2);
    expect(text()).toContain('post-9の本文。');
    open(NotificationsScreen, '/notifications');
    open(RemoteUserScreen, '/remote-users/account-2');
    await settle();

    expect(text()).toContain('post-9の本文。');
  });

  it('記事の編集中に離れて戻ると、入力した内容が残る', async () => {
    const article = { articleId: 'article-1', title: '元の題名', status: 'draft', rootPostId: null, createdAt: START };
    overrides = [
      [/\/articles\/article-1\/edit$/, () => ({ title: '元の題名', markdown: '本文', updatedAt: 1 })],
      [/\/articles\/article-1$/, () => ({ article, thread: [], body: { html: '<p>本文</p>', updatedAt: 1 } })],
    ];
    open(ArticleDetailScreen, '/articles/article-1');
    await settle();
    [...document.querySelectorAll('button')].find((button) => button.textContent === '編集')!.click();
    await settle();
    const title = () => document.querySelector<HTMLInputElement>('input[aria-label="タイトル"]');
    title()!.value = '書きかけの題名';
    title()!.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(2);
    open(NotificationsScreen, '/notifications');
    open(ArticleDetailScreen, '/articles/article-1');

    expect(title()?.value).toBe('書きかけの題名');
  });
});
