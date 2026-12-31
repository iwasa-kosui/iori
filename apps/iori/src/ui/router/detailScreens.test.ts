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
import { SearchScreen } from '../pages/search.tsx';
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

type Override = readonly [RegExp, (init: RequestInit | undefined) => unknown];

let overrides: readonly Override[];
let held: Array<() => void> | undefined;
let root: ReturnType<typeof createRoot>;
let visits = 0;

const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const { pathname } = new URL(String(input), 'https://iori.test');
  if (held !== undefined) await new Promise<void>((resolve) => held!.push(resolve));
  const found = overrides.find(([pattern]) => pattern.test(pathname));
  const body = await found?.[1](init);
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
          [/\/articles\/article-1$/, async (init) => {
            if (init?.method === 'PUT') await saved;
            return responses[1]![1](init);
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
  });
});
