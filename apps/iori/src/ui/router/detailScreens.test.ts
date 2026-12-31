// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { blueskyItem, localStatus, notification, remoteAccount, respondToScreen } from '../../testing/screenApi.ts';
import { AboutScreen } from '../pages/about.tsx';
import { ArticleDetailScreen } from '../pages/articleDetail.tsx';
import { BlueskyFeedsScreen } from '../pages/blueskyFeeds.tsx';
import { BlueskyPostScreen } from '../pages/blueskyPost.tsx';
import { BlueskyProfileScreen } from '../pages/blueskyProfile.tsx';
import { BookmarksScreen } from '../pages/bookmarks.tsx';
import { HomeScreen } from '../pages/home.tsx';
import { LikedPostsScreen } from '../pages/likedPosts.tsx';
import { LocalPostScreen } from '../pages/localPost.tsx';
import { LocalUserScreen } from '../pages/localUser.tsx';
import { MessagesScreen } from '../pages/messages.tsx';
import { NotificationsScreen } from '../pages/notifications.tsx';
import { RemoteUserScreen } from '../pages/remoteUser.tsx';
import { SearchScreen } from '../pages/search.tsx';
import { knownContent } from './knownContent.ts';
import { publishPostChange } from './postChanges.ts';
import type { Screen } from './screenModules.ts';
import { clearShownData } from './shownData.ts';
import { ScreenPath } from './useScreenState.ts';

vi.mock('../components/askConfirmation.tsx', () => ({ confirmDialog: async () => true }));

const FRAME_MS = 16;
const START = Date.UTC(2026, 0, 2, 12, 0, 0);
const BLUESKY_POST_PATH = '/bluesky/profile/did:plc:author/post/3kabc';

const statusOf = (id: string, values: Partial<Status> = {}): Status => ({
  ...localStatus,
  id,
  content: `<p>${id}の本文。</p>`,
  ...values,
});

type Override = readonly [RegExp, (init: RequestInit | undefined, url: URL) => unknown];

let overrides: readonly Override[];
let held: Array<() => void> | undefined;
let root: ReturnType<typeof createRoot>;
let visits = 0;

const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(String(input), 'https://iori.test');
  if (held !== undefined) await new Promise<void>((resolve) => held!.push(resolve));
  const found = overrides.find(([pattern]) => pattern.test(url.pathname));
  const body = await found?.[1](init, url);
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
const buttonOf = (label: string) =>
  [...document.querySelectorAll('button:not([role="tab"])')].find((button) => button.textContent === label) as
    | HTMLElement
    | undefined;
const goBackTo = async (url: string) => {
  window.history.replaceState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
  await settle();
};
const chooseFromMenu = async (label: string, within: ParentNode = document) => {
  within.querySelector<HTMLElement>('button[aria-haspopup="menu"]')!.click();
  await settle(2);
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === label)!.click();
  await settle(2);
};
const scrollTo = async (y: number) => {
  vi.stubGlobal('scrollY', y);
  window.dispatchEvent(new Event('scroll'));
  await settle();
};
const newItemsPill = () => document.querySelector<HTMLElement>('button[data-kbd-top-bar]');
const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;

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

  describe('記事の編集', () => {
    const article = { articleId: 'article-1', title: '元の題名', status: 'draft', rootPostId: null, createdAt: START };
    const title = () => document.querySelector<HTMLInputElement>('input[aria-label="タイトル"]');
    const startEditing = async () => {
      open(ArticleDetailScreen, '/articles/article-1');
      await settle();
      buttonOf('編集')!.click();
      await settle();
      title()!.value = '書きかけの題名';
      title()!.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(2);
    };
    const leaveAndReturn = async () => {
      open(NotificationsScreen, '/notifications');
      await settle();
      open(ArticleDetailScreen, '/articles/article-1');
    };

    beforeEach(() => {
      overrides = [
        [/\/articles\/article-1\/edit$/, () => ({ title: '元の題名', markdown: '本文', updatedAt: 1 })],
        [
          /\/articles\/article-1$/,
          () => ({ article, thread: [], body: { html: '<p>本文</p>', updatedAt: 1 } }),
        ],
      ];
    });

    it('途中で離れて戻ると、入力した内容が残る', async () => {
      await startEditing();
      await leaveAndReturn();

      expect(title()?.value).toBe('書きかけの題名');
    });

    it.each(['キャンセル', '保存'])('前に残した下書きを%sしたら、開き直しても編集画面を出さない', async (label) => {
      await startEditing();
      await leaveAndReturn();
      buttonOf(label)!.click();
      await settle();
      expect(title()).toBeNull();

      await leaveAndReturn();

      expect(title()).toBeNull();
      expect(text()).toContain('元の題名');
    });

    it.each([false, true])(
      '保存の送信中に離れ、完了した後に戻ると、編集画面を出さない(途中で一度戻る: %s)',
      async (returnsOnce) => {
        await startEditing();
        await leaveAndReturn();
        let finish: () => void = () => {};
        const saved = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const responses = overrides;
        overrides = [
          [/\/articles\/article-1$/, async (init, url) => {
            if (init?.method === 'PUT') await saved;
            return responses[1]![1](init, url);
          }],
          ...responses,
        ];
        buttonOf('保存')!.click();
        await settle(2);
        if (returnsOnce) await leaveAndReturn();
        open(NotificationsScreen, '/notifications');
        finish();
        await settle();

        open(ArticleDetailScreen, '/articles/article-1');

        expect(title()).toBeNull();
      },
    );
  });

  it.each<readonly [string, Screen, string, string]>([
    ['/bluesky/profile/carol.bsky.social', BlueskyProfileScreen, '?tab=media', 'メディア'],
    ['/remote-users/account-2', RemoteUserScreen, '?tab=following', 'フォロー'],
  ])('%s のタブだけが違う履歴へ移ると、URL のタブを表示する', async (path, Screen, search, label) => {
    open(Screen, path);
    await settle();
    expect(selectedTab()).toBe('投稿');

    await goBackTo(`${path}${search}`);
    expect(selectedTab()).toBe(label);

    await goBackTo(path);
    expect(selectedTab()).toBe('投稿');
  });

  it.each<readonly [string, Screen, string]>([
    ['/bluesky/profile/carol.bsky.social?tab=media', BlueskyProfileScreen, 'メディア'],
    ['/remote-users/account-2?tab=following', RemoteUserScreen, 'フォロー'],
    ['/likes?source=bluesky', LikedPostsScreen, 'Bluesky'],
    ['/bookmarks?source=bluesky', BookmarksScreen, 'Bluesky'],
    ['/search?source=bluesky-actors', SearchScreen, 'Bluesky のユーザー'],
    ['/messages?tab=bluesky', MessagesScreen, 'Bluesky1'],
  ])('%s から戻って次の画面を待つ間は、タブを切り替えない', async (url, Screen, label) => {
    open(Screen, url);
    await settle();
    expect(selectedTab()).toBe(label);

    await goBackTo('/notifications');

    expect(selectedTab()).toBe(label);
  });

  it('フィードから戻って次の画面を待つ間は、フィードを切り替えない', async () => {
    const feedOf = (id: string) => ({
      uri: `at://a/app.bsky.feed.generator/${id}`,
      kind: 'feed',
      pinned: true,
      displayName: id,
    });
    overrides = [[/\/bluesky\/feeds$/, () => ({ feeds: [feedOf('one'), feedOf('two')] })]];
    open(BlueskyFeedsScreen, `/feeds?uri=${encodeURIComponent('at://a/app.bsky.feed.generator/two')}`);
    await settle();
    expect(selectedTab()).toContain('two');

    await goBackTo('/notifications');

    expect(selectedTab()).toContain('two');
  });

  describe('投稿のメニューからのミュートとブロック', () => {
    const bobsPost = statusOf('post-9', { account: remoteAccount });
    const relation = { id: 'account-2', following: false, muting: false, blocking: false };
    let state: { muted: boolean; blocked: boolean };

    beforeEach(() => {
      state = { muted: true, blocked: true };
      const change = (next: Partial<typeof state>) => {
        state = { ...state, ...next };
        return {
          ...relation,
          muting: state.muted,
          blocking: state.blocked,
          muted: state.muted,
          blockUri: state.blocked ? 'at://me/block/1' : null,
        };
      };
      overrides = [
        [/\/accounts\/account-2\/mute$/, () => change({ muted: true })],
        [/\/accounts\/account-2\/unmute$/, () => change({ muted: false })],
        [/\/accounts\/account-2\/block$/, () => change({ blocked: true })],
        [/\/accounts\/account-2\/unblock$/, () => change({ blocked: false })],
        [/\/bluesky\/mutes$/, (init) => change({ muted: init?.method === 'POST' })],
        [/\/bluesky\/blocks$/, (init) => change({ blocked: init?.method === 'POST' })],
        [/\/accounts\/relationships/, () => [change({})]],
        [/\/bluesky\/moderation/, () => change({})],
        [/\/accounts\/account-2\/statuses/, () => []],
        [/\/profiles\/[^/]+\/feed$/, () => ({ items: [], cursor: null, unavailable: null })],
        [/^\/api\/v1\/timelines\/home/, () => [bobsPost]],
        [/\/bluesky\/timeline/, () => ({ items: [], cursor: null, nextBefore: null, nextBeforeId: null })],
      ];
    });

    it.each<readonly [string, string, Screen, string, Screen, string]>([
      [
        'ミュート',
        '/remote-users/account-2',
        RemoteUserScreen,
        '/',
        HomeScreen,
        '@bob@remote.example',
      ],
      [
        'ブロック',
        '/remote-users/account-2',
        RemoteUserScreen,
        '/',
        HomeScreen,
        '@bob@remote.example',
      ],
      [
        'ミュート',
        '/bluesky/profile/did:plc:author',
        BlueskyProfileScreen,
        BLUESKY_POST_PATH,
        BlueskyPostScreen,
        '@carol.bsky.social',
      ],
      [
        'ブロック',
        '/bluesky/profile/did:plc:author',
        BlueskyProfileScreen,
        BLUESKY_POST_PATH,
        BlueskyPostScreen,
        '@carol.bsky.social',
      ],
    ])(
      '%sを解除した直後に投稿のメニューからやり直すと、%s に戻っても反映している',
      async (action, url, Profile, postUrl, Post, handle) => {
        open(Profile, url);
        await settle();
        await chooseFromMenu(`${action}解除`);
        expect(text()).not.toContain(`${action}中`);
        open(Post, postUrl);
        await settle();
        await chooseFromMenu(`${handle} を${action}`, document.querySelector('article')!);
        holdResponses();

        open(Profile, url);
        expect(text()).toContain(`${action}中`);
        await releaseResponses();

        expect(text()).toContain(`${action}中`);
      },
    );
  });

  describe('フォローの操作', () => {
    const DAVE = 'did:plc:dave';
    const LIST_URL = '/bluesky/profile/carol.bsky.social?tab=follows';
    const DAVE_URL = `/bluesky/profile/${DAVE}`;
    const actorOf = (did: string, followedByMe: boolean) => ({
      did,
      handle: `${did.split(':')[2]}.bsky.social`,
      displayName: did,
      avatar: null,
      description: null,
      followedByMe,
    });
    const listButton = () => document.querySelector<HTMLElement>('section[aria-label="フォロー"] button');
    const profileButton = () => buttonOf('フォロー') ?? buttonOf('フォロー解除');
    let isFollowed: boolean;

    beforeEach(() => {
      isFollowed = false;
      const profile = {
        did: DAVE,
        handle: 'dave.bsky.social',
        displayName: 'デイブ',
        avatar: null,
        banner: null,
        description: '',
        followersCount: 1,
        followsCount: 1,
        postsCount: 1,
        followedBy: false,
        isSelf: false,
      };
      overrides = [
        [/\/bluesky\/follows$/, (init) => init?.method === 'POST' ? { followUri: 'at://me/follow/1' } : {}],
        [/\/profiles\/[^/]+\/follows$/, () => ({
          actors: [actorOf(DAVE, isFollowed)],
          cursor: null,
          viewerDid: 'did:plc:me',
        })],
        [/\/profiles\/did%3Aplc%3Adave$/, () => ({ ...profile, followUri: isFollowed ? 'at://me/follow/1' : null })],
        [/\/accounts\/account-[12]\/follow$/, () => ({ id: 'account-2', following: true })],
        [/\/accounts\/account-[12]\/mute$/, () => ({ id: 'account-2', muting: true })],
        [/\/bluesky\/mutes$/, () => ({ muted: true })],
        [
          /\/accounts\/relationships/,
          () => [{ id: 'account-2', following: isFollowed, muting: false, blocking: false }],
        ],
        [/\/accounts\/lookup/, () => ({ ...localStatus.account, id: 'account-1', username: 'dave', acct: 'dave' })],
        [/\/accounts\/verify_credentials/, () => ({ ...localStatus.account, id: 'me' })],
      ];
    });

    it('一覧でフォローして離れると、戻ったときも、取得し直した後も、フォロー解除のボタンを出す', async () => {
      open(BlueskyProfileScreen, LIST_URL);
      await settle();
      listButton()!.click();
      await settle();
      expect(listButton()?.textContent).toBe('フォロー解除');
      open(NotificationsScreen, '/notifications');
      await settle();
      isFollowed = true;
      holdResponses();

      open(BlueskyProfileScreen, LIST_URL);
      expect(listButton()?.textContent).toBe('フォロー解除');
      await releaseResponses();

      expect(listButton()?.textContent).toBe('フォロー解除');
    });

    it('一覧へ戻ると、応答を待つ間も、自分の行にフォローのボタンを出さない', async () => {
      overrides = [
        [/\/profiles\/[^/]+\/follows$/, () => ({ actors: [actorOf(DAVE, false)], cursor: null, viewerDid: DAVE })],
        ...overrides,
      ];
      open(BlueskyProfileScreen, LIST_URL);
      await settle();
      expect(listButton()).toBeNull();
      open(NotificationsScreen, '/notifications');
      await settle();
      holdResponses();

      open(BlueskyProfileScreen, LIST_URL);

      expect(text()).toContain('@dave.bsky.social');
      expect(listButton()).toBeNull();
    });

    it('一覧でフォローして離れ、戻ってから解除すると、フォローの記録の URI を渡す', async () => {
      const removed: Array<string | null> = [];
      overrides = [
        [/\/bluesky\/follows$/, (init, url) => {
          if (init?.method === 'DELETE') removed.push(url.searchParams.get('followUri'));
          return init?.method === 'POST' ? { followUri: 'at://me/follow/1' } : { following: false };
        }],
        ...overrides,
      ];
      open(BlueskyProfileScreen, LIST_URL);
      await settle();
      listButton()!.click();
      await settle();
      open(NotificationsScreen, '/notifications');
      await settle();
      open(BlueskyProfileScreen, LIST_URL);
      await settle();

      listButton()!.click();
      await settle();

      expect(removed).toEqual(['at://me/follow/1']);
      expect(listButton()?.textContent).toBe('フォロー');
    });

    it('一覧を取得し直した結果が変わっていたら、ボタンに反映する', async () => {
      open(BlueskyProfileScreen, LIST_URL);
      await settle();
      open(NotificationsScreen, '/notifications');
      isFollowed = true;

      open(BlueskyProfileScreen, LIST_URL);
      await settle();

      expect(listButton()?.textContent).toBe('フォロー解除');
    });

    it('相手のプロフィールでフォローすると、残した一覧と検索の結果にも反映する', async () => {
      overrides = [
        [/\/bluesky\/search\/actors/, () => ({ actors: [actorOf(DAVE, false)], cursor: null })],
        ...overrides,
      ];
      open(SearchScreen, '/search?source=bluesky-actors');
      await settle();
      const query = document.querySelector<HTMLInputElement>('input[type="search"]')!;
      query.value = 'dave';
      query.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      document.querySelector('form')!.dispatchEvent(
        new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }),
      );
      await settle();
      expect(text()).toContain('@dave.bsky.social');
      expect(text()).not.toContain('フォロー中');
      open(BlueskyProfileScreen, LIST_URL);
      await settle();
      open(BlueskyProfileScreen, DAVE_URL);
      await settle();
      profileButton()!.click();
      await settle();
      holdResponses();

      open(BlueskyProfileScreen, LIST_URL);
      expect(listButton()?.textContent).toBe('フォロー解除');
      open(SearchScreen, '/search?source=bluesky-actors');
      expect(text()).toContain('フォロー中');
    });

    it('一覧でフォローすると、残した相手のプロフィールにも反映する', async () => {
      open(BlueskyProfileScreen, DAVE_URL);
      await settle();
      expect(profileButton()?.textContent).toBe('フォロー');
      open(BlueskyProfileScreen, LIST_URL);
      await settle();
      listButton()!.click();
      await settle();
      holdResponses();

      open(BlueskyProfileScreen, DAVE_URL);

      expect(profileButton()?.textContent).toBe('フォロー解除');
    });

    it.each<readonly [string, Screen]>([
      [DAVE_URL, BlueskyProfileScreen],
      ['/remote-users/account-2', RemoteUserScreen],
      ['/users/dave', LocalUserScreen],
    ])('%s の更新を待つ間にフォローしても、古い応答で戻さない', async (url, Screen) => {
      open(Screen, url);
      await settle();
      open(NotificationsScreen, '/notifications');
      await settle();
      holdResponses();
      open(Screen, url);
      await settle(2);
      const refresh = held!.splice(0);
      profileButton()!.click();
      await settle(2);
      held!.splice(0).forEach((release) => release());
      await settle(2);
      expect(profileButton()?.textContent).toBe('フォロー解除');

      refresh.forEach((release) => release());
      await releaseResponses();

      expect(profileButton()?.textContent).toBe('フォロー解除');
    });

    it.each<readonly [string, Screen]>([
      [DAVE_URL, BlueskyProfileScreen],
      ['/remote-users/account-2', RemoteUserScreen],
    ])('%s の更新を待つ間にミュートしても、古い応答で戻さない', async (url, Screen) => {
      open(Screen, url);
      await settle();
      open(NotificationsScreen, '/notifications');
      await settle();
      holdResponses();
      open(Screen, url);
      await settle(2);
      const refresh = held!.splice(0);
      press('button[aria-haspopup="menu"]');
      await settle(2);
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent === 'ミュート')!
        .click();
      await settle(2);
      held!.splice(0).forEach((release) => release());
      await settle(2);
      expect(text()).toContain('ミュート中');

      refresh.forEach((release) => release());
      await releaseResponses();

      expect(text()).toContain('ミュート中');
    });
  });

  describe('相手のサーバーからの取り込み', () => {
    const remote = statusOf('post-1', { account: remoteAccount });
    let imports: number;
    let isImported: boolean;
    let respondToImport: () => unknown;

    beforeEach(() => {
      imports = 0;
      isImported = false;
      respondToImport = () => {
        isImported = true;
        return { fetched: 1 };
      };
      const importRemote = () => {
        imports += 1;
        return respondToImport();
      };
      overrides = [
        [/\/(remote-context|remote-statuses)$/, importRemote],
        [/^\/api\/v1\/statuses\/post-1$/, () => remote],
        [/\/context$/, () => ({ ancestors: [], descendants: isImported ? [statusOf('imported')] : [] })],
        [
          /\/accounts\/account-2\/statuses/,
          () => isImported ? [remote, statusOf('imported', { account: remoteAccount })] : [remote],
        ],
      ];
    });

    describe.each<readonly [string, Screen]>([
      ['/posts/post-1', LocalPostScreen],
      ['/remote-users/account-2', RemoteUserScreen],
    ])('%s', (url, Screen) => {
      it('終わっていれば、戻ったときに取り込み直さない', async () => {
        open(Screen, url);
        await settle();
        expect(text()).toContain('importedの本文。');
        open(NotificationsScreen, '/notifications');
        await settle();
        open(Screen, url);
        await settle();

        expect(imports).toBe(1);
        expect(text()).toContain('importedの本文。');
      });

      it('終わる前に離れて戻ると、取り込みをやり直して結果を出す', async () => {
        const succeed = respondToImport;
        respondToImport = () => new Promise(() => {});
        open(Screen, url);
        await settle();
        expect(text()).toContain('post-1の本文。');
        open(NotificationsScreen, '/notifications');
        await settle();
        respondToImport = succeed;

        open(Screen, url);
        await settle();

        expect(text()).toContain('importedの本文。');
      });

      it('失敗したまま離れて戻ると、取り込みをやり直す', async () => {
        const succeed = respondToImport;
        respondToImport = () => Response.json({ error: 'x' }, { status: 502 });
        open(Screen, url);
        await settle();
        open(NotificationsScreen, '/notifications');
        await settle();
        respondToImport = succeed;

        open(Screen, url);
        await settle();

        expect(text()).toContain('importedの本文。');
      });

      it('離れた後に終わっていれば、取り込み直さずに結果を出す', async () => {
        const succeed = respondToImport;
        let finish: (value: unknown) => void = () => {};
        respondToImport = () =>
          new Promise((resolve) => {
            finish = resolve;
          });
        open(Screen, url);
        await settle();
        open(NotificationsScreen, '/notifications');
        finish(succeed());
        await settle();

        open(Screen, url);
        await settle();

        expect(imports).toBe(1);
        expect(text()).toContain('importedの本文。');
      });
    });

    describe('途中で離れて戻り、先頭を離れて読んでいるとき', () => {
      const url = '/remote-users/account-2';
      const PAGE = 20;
      const postOf = (index: number) =>
        statusOf(`post-${index}`, {
          account: remoteAccount,
          created_at: new Date(START - index * 60_000).toISOString(),
        });
      const shownPosts = () =>
        [...document.querySelectorAll('[data-kbd-post]')].map((post) => post.getAttribute('data-kbd-post'));
      /** 応答する投稿の番号。新しい順 */
      let before: readonly number[];
      let after: readonly number[];
      let finish: () => void;

      const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index);
      const returnAndRead = async () => {
        respondToImport = () => new Promise(() => {});
        overrides = [
          [/\/accounts\/account-2\/statuses/, (_init, requested) => {
            const all = isImported ? after : before;
            const maxId = requested.searchParams.get('max_id');
            const start = maxId === null ? 0 : all.indexOf(Number(maxId.split('-')[1])) + 1;
            const page = all.slice(start, start + PAGE).map(postOf);
            const headers = new Headers();
            if (start + PAGE < all.length) {
              headers.set('Link', `<https://iori.test${requested.pathname}?max_id=${page.at(-1)!.id}>; rel="next"`);
            }
            return Response.json(page, { headers });
          }],
          ...overrides,
        ];
        open(RemoteUserScreen, url);
        await settle(80);
        expect(shownPosts()).toEqual(before.map((index) => `post-${index}`));
        open(NotificationsScreen, '/notifications');
        await settle();
        respondToImport = () =>
          new Promise((resolve) => {
            finish = () => {
              isImported = true;
              resolve({ fetched: 1 });
            };
          });
        open(RemoteUserScreen, url);
        await scrollTo(800);
      };

      it('見えている一覧の間に入る投稿は、先頭に戻るまで足さずに知らせる', async () => {
        before = [1, 3, 5];
        after = [0, 1, 2, 3, 5];
        await returnAndRead();

        finish();
        await settle();
        expect(shownPosts()).toEqual(['post-1', 'post-3', 'post-5']);
        expect(newItemsPill()?.textContent).toBe('2件の新しい投稿');

        await scrollTo(0);
        expect(shownPosts()).toEqual(['post-0', 'post-1', 'post-2', 'post-3', 'post-5']);
        expect(newItemsPill()).toBeNull();
      });

      it('続きまで読んだ一覧でも、最新のページに入った投稿を知らせて足す', async () => {
        before = range(1, 31);
        after = range(0, 31);
        await returnAndRead();

        finish();
        await settle();
        expect(shownPosts()[0]).toBe('post-1');
        expect(newItemsPill()?.textContent).toBe('1件の新しい投稿');

        await scrollTo(0);
        expect(shownPosts()).toEqual(after.map((index) => `post-${index}`));
        expect(imports).toBe(2);
      });

      it('最後まで読んだ一覧より古い投稿は、読んでいる位置を動かさずに後ろへ足す', async () => {
        before = range(0, 30);
        after = range(0, 60);
        await returnAndRead();

        finish();
        await settle(120);

        expect(shownPosts()).toEqual(after.map((index) => `post-${index}`));
        expect(newItemsPill()).toBeNull();
      });
    });
  });
});
