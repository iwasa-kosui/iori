// @vitest-environment jsdom
import { useEffect } from 'hono/jsx';
import { createElement } from 'hono/jsx/dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { SCREEN_POSITIONS_KEY } from '../api/responseCache.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import type { InPageScreen } from './inPageRoutes.ts';
import { leaveGuard } from './leaveGuard.ts';
import { handleSameScreenPress, navigateTo, requireFullLoad } from './navigate.ts';
import { pendingSaves } from './pendingSaves.ts';
import { type DocumentLoader, startRouter } from './router.tsx';
import { createScreenModules, type Screen, screenLoaders } from './screenModules.ts';
import { pushScreenUrl } from './screenUrl.ts';
import { clearShownData } from './shownData.ts';
import { useLeaveGuard } from './useLeaveGuard.ts';
import { useScreenNavigation } from './useScreenNavigation.ts';

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const FRAMES_MS = 40;
/** 場所取りを出すまでの時間より長くする */
const SLOW_MS = 120;

let mounted: string[];
let asks: boolean;
let leaveNavigation: ReturnType<typeof useScreenNavigation>;

const screenOf = (name: string): Screen => ({ pathname }) => {
  const navigation = useScreenNavigation();
  leaveNavigation = navigation;
  useLeaveGuard(asks);
  useEffect(() => {
    mounted.push(name);
  }, []);
  return createElement('p', { id: 'content' }, `${name} ${pathname}`) as never;
};

const text = () => document.getElementById('root')!.textContent;
const link = (href: string) => document.querySelector<HTMLAnchorElement>(`nav a[href="${href}"]`)!;
const currentLinks = () => [...document.querySelectorAll('nav a[aria-current]')].map((a) => a.getAttribute('href'));
const press = (href: string): boolean =>
  link(href).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((button) => button.textContent === label);
const answer = async (label: string) => {
  await wait(FRAMES_MS);
  // 二度押しで確定させないための時間を過ぎた後に押す
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
  dialogButton(label)!.click();
  vi.mocked(performance.now).mockRestore();
  await wait(FRAMES_MS);
};

const loader = { assign: vi.fn(), replace: vi.fn(), reload: vi.fn() } satisfies DocumentLoader;
let load: Partial<Record<InPageScreen, () => Promise<Screen>>>;
let stop: (() => void) | undefined;

const resume = () => {
  const url = window.location.pathname;
  const loaders = Object.fromEntries(
    Object.keys(screenLoaders).map((name) => [
      name,
      () => (load[name as InPageScreen] ?? (async () => screenOf(name)))(),
    ]),
  ) as typeof screenLoaders;
  const screen = url.startsWith('/settings') ? 'settings' : 'home';
  stop = startRouter(createScreenModules(loaders, { screen, Screen: screenOf(screen) }), loader);
};

const begin = (url = '/') => {
  window.history.pushState(null, '', url);
  resume();
};

describe('画面内の移動', () => {
  beforeEach(() => {
    mounted = [];
    asks = false;
    load = {};
    sessionStorage.clear();
    Object.values(loader).forEach((method) => method.mockClear());
    // 確認とお知らせの部品は、最初に置いた要素を使い続ける
    document.querySelector('.shell')?.remove();
    document.body.insertAdjacentHTML(
      'afterbegin',
      `
      <div class="shell"><aside class="side"><nav>
        ${
        ['/', '/likes', '/notifications', '/settings', '/settings/account', '/settings/profile', '/users/alice'].map((
          href,
        ) => `<a href="${href}">${href}</a>`).join('')
      }
      </nav></aside><main><div id="root" data-is-logged-in="true" data-user-id="user-1" data-site-name="テスト"></div></main></div>`,
    );
    vi.stubGlobal('scrollTo', () => {});
    vi.stubGlobal('fetch', async () => Response.json({ version: 'v1' }));
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    stop?.();
    await wait(FRAMES_MS);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('リンクを押すと、文書を読み直さずに画面、URL、題名、現在地、フォーカスを替える', async () => {
    begin();
    await wait(FRAMES_MS);

    expect(press('/likes')).toBe(false);
    await wait(FRAMES_MS);

    expect(text()).toBe('likedPosts /likes');
    expect(window.location.pathname).toBe('/likes');
    expect(document.title).toBe('いいねした投稿 | テスト');
    expect(currentLinks()).toEqual(['/likes']);
    expect(document.activeElement?.tagName).toBe('MAIN');
    expect(loader.assign).not.toHaveBeenCalled();
  });

  it('対象外のリンクは、ブラウザーに任せる', async () => {
    begin();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    const seen = vi.fn((clicked: Event) => {
      const wasPrevented = clicked.defaultPrevented;
      clicked.preventDefault();
      return wasPrevented;
    });
    document.addEventListener('click', seen, { once: true });

    link('/users/alice').dispatchEvent(event);

    expect(seen).toHaveReturnedWith(false);
    expect(text()).toBe('home /');
  });

  it('戻ると前の画面を出し、進むと次の画面を出す', async () => {
    begin();
    press('/likes');
    await wait(FRAMES_MS);
    press('/notifications');
    await wait(FRAMES_MS);

    window.history.back();
    await wait(FRAMES_MS);
    expect([text(), currentLinks()]).toEqual(['likedPosts /likes', ['/likes']]);

    window.history.forward();
    await wait(FRAMES_MS);
    expect([text(), currentLinks()]).toEqual(['notifications /notifications', ['/notifications']]);
  });

  it('続けて押したら、先に押した画面が後から届いても出さない', async () => {
    let arrive: (screen: Screen) => void = () => {};
    load = { likedPosts: () => new Promise((resolve) => (arrive = resolve)) };
    begin();
    const before = window.history.length;
    press('/likes');
    press('/notifications');
    await wait(FRAMES_MS);
    arrive(screenOf('likedPosts'));
    await wait(SLOW_MS);

    expect(text()).toBe('notifications /notifications');
    expect(window.history.length).toBe(before + 1);
  });

  it('戻った画面を待つ間に進み直したら、後から届いた画面を出さない', async () => {
    let arrive: (screen: Screen) => void = () => {};
    load = { home: () => new Promise((resolve) => (arrive = resolve)) };
    window.history.pushState({ key: 'older', index: 0 }, '', '/');
    window.history.pushState({ key: 'settings', index: 1 }, '', '/settings');
    resume();
    window.history.back();
    await wait(20);
    window.history.forward();
    await wait(20);
    arrive(screenOf('home'));
    await wait(SLOW_MS);

    expect([text(), window.location.pathname]).toEqual(['settings /settings', '/settings']);
  });

  it('画面のスクリプトが遅ければ場所取りを出し、届いたら替える。履歴は1つだけ足す', async () => {
    let arrive: (screen: Screen) => void = () => {};
    load = { notifications: () => new Promise((resolve) => (arrive = resolve)) };
    begin();
    const before = window.history.length;
    press('/notifications');
    await wait(SLOW_MS);
    expect(text()).toContain('読み込み中');
    expect(window.location.pathname).toBe('/notifications');

    arrive(screenOf('notifications'));
    await wait(FRAMES_MS);

    expect(text()).toBe('notifications /notifications');
    expect(window.history.length).toBe(before + 1);
  });

  it('画面のスクリプトが配備で消えていたら、行き先を1回だけ読み直し、また失敗したら止める', async () => {
    load = { likedPosts: () => Promise.reject(new TypeError('404')) };
    begin();
    press('/likes');
    await wait(FRAMES_MS);
    expect(loader.assign.mock.calls).toEqual([['/likes']]);

    press('/likes');
    await wait(FRAMES_MS);

    expect(loader.assign).toHaveBeenCalledTimes(1);
    expect(text()).toContain('画面を読み込めませんでした');
  });

  it('通信できなければ、表示中の画面を残して知らせる', async () => {
    load = { likedPosts: () => Promise.reject(new TypeError('Failed to fetch')) };
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    begin();
    markAsCurrent('/');
    press('/likes');
    await wait(SLOW_MS);

    expect(text()).toBe('home /');
    expect(window.location.pathname).toBe('/');
    expect(currentLinks()).toEqual(['/']);
    expect(document.querySelector('.toast')?.textContent).toContain('通信に失敗しました');
    expect(Object.values(loader).flatMap((method) => method.mock.calls)).toEqual([]);
  });

  const markAsCurrent = (href: string) => link(href).setAttribute('aria-current', 'page');

  it('次の画面が描画中に例外を出したら、行き先を読み直す', async () => {
    load = {
      likedPosts: async () => () => {
        throw new Error('broken');
      },
    };
    begin();
    press('/likes');
    await wait(FRAMES_MS);

    expect(window.location.pathname).toBe('/likes');
    expect(loader.reload).toHaveBeenCalledTimes(1);
  });

  it('設定の中で移るときは、画面を作り直さない', async () => {
    begin('/settings');
    await wait(FRAMES_MS);
    press('/settings/profile');
    await wait(FRAMES_MS);

    expect(text()).toBe('settings /settings/profile');
    expect(mounted).toEqual(['settings']);
  });

  it('表示中の画面のリンクを押すと開き直し、画面が動きを決めていればそれに従う', async () => {
    begin();
    await wait(FRAMES_MS);
    press('/');
    await wait(FRAMES_MS);
    expect(mounted).toEqual(['home', 'home']);

    const scrollToTop = vi.fn();
    const release = handleSameScreenPress(scrollToTop);
    press('/');
    await wait(FRAMES_MS);
    release();

    expect(mounted).toEqual(['home', 'home']);
    expect(scrollToTop).toHaveBeenCalledTimes(1);
  });

  it('画面の中の URL の変更や # への移動の後も、履歴の順番を保つ', async () => {
    begin();
    press('/likes');
    await wait(FRAMES_MS);
    pushScreenUrl('/likes?source=bluesky');
    window.location.hash = '#x';
    await wait(FRAMES_MS);

    expect(window.history.state.index).toBe(3);
    window.history.go(-3);
    await wait(FRAMES_MS);
    expect(text()).toBe('home /');
  });

  it('応答の後の移動は、画面を離れた後なら何もしない', async () => {
    begin();
    const left = leaveNavigation;
    press('/likes');
    await wait(FRAMES_MS);

    left.replace('/notifications');
    await wait(FRAMES_MS);

    expect(text()).toBe('likedPosts /likes');
  });

  it('画面を移ったら、前の画面の確認を取り消す', async () => {
    begin();
    const answered = confirmDialog({ title: '投稿を削除しますか？', confirmLabel: '削除' });
    await wait(FRAMES_MS);
    press('/likes');

    expect(await answered).toBe(false);
    expect(document.querySelector('dialog')).toBeNull();
  });

  describe('入力した内容が残っているとき', () => {
    beforeEach(async () => {
      asks = true;
      begin();
      await wait(FRAMES_MS);
      asks = false;
    });

    it('リンクを押すと確認し、キャンセルすれば移らない', async () => {
      press('/likes');
      await answer('キャンセル');

      expect([text(), window.location.pathname]).toEqual(['home /', '/']);
    });

    it('リンクを押して破棄すれば移る', async () => {
      press('/likes');
      await answer('破棄');

      expect([text(), window.location.pathname]).toEqual(['likedPosts /likes', '/likes']);
    });
  });

  it.each([['キャンセル', 'notifications /notifications', 2], ['破棄', 'home /', 0]])(
    '戻る操作も確認し、「%s」なら %s を出す',
    async (label, expected, index) => {
      begin();
      press('/likes');
      await wait(FRAMES_MS);
      asks = true;
      press('/notifications');
      await wait(FRAMES_MS);
      asks = false;

      window.history.go(-2);
      await answer(label);
      await wait(FRAMES_MS);

      expect(text()).toBe(expected);
      expect(window.history.state.index).toBe(index);
    },
  );

  describe('設定の入力が残っているとき', () => {
    beforeEach(async () => {
      asks = true;
      begin('/settings/profile');
      await wait(FRAMES_MS);
    });

    it('同じ本文を出す /settings と /settings/profile の間は、確認せずに入力を残して移る', async () => {
      press('/settings');
      await wait(FRAMES_MS);
      expect([text(), document.querySelector('dialog')]).toEqual(['settings /settings', null]);

      window.history.back();
      await wait(FRAMES_MS);

      expect([text(), document.querySelector('dialog')]).toEqual(['settings /settings/profile', null]);
      expect(mounted).toEqual(['settings']);
    });

    it('別の本文へ移るときは確認する', async () => {
      press('/settings/account');
      await answer('キャンセル');

      expect(text()).toBe('settings /settings/profile');
    });
  });

  it('利用者の内容を破棄した後は、文書を離れても、画面の位置を書き戻さない', async () => {
    begin();
    press('/likes');
    await wait(FRAMES_MS);
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorage.getItem(SCREEN_POSITIONS_KEY)).not.toBeNull();

    clearShownData();
    window.dispatchEvent(new Event('pagehide'));

    expect(sessionStorage.getItem(SCREEN_POSITIONS_KEY)).toBeNull();
  });

  describe('新しい版を見つけた後', () => {
    let wasReleased: boolean | undefined;

    // 読み直すまで取り消せないので、最後に置く
    beforeAll(requireFullLoad);
    beforeEach(() => {
      wasReleased = undefined;
      leaveGuard.add(async () => true)();
      loader.assign.mockImplementationOnce(() => {
        wasReleased = leaveGuard.isReleased();
      });
    });

    it('次の移動で行き先を読み直す', async () => {
      begin();
      navigateTo('/likes');
      await wait(FRAMES_MS);

      expect(loader.assign.mock.calls).toEqual([['/likes']]);
      expect(text()).toBe('home /');
    });

    it('自動保存が終わるのを待ってから読み直し、確認していない離脱の警告は残す', async () => {
      let finish: (isSaved: boolean) => void = () => {};
      pendingSaves.track(new Promise((resolve) => (finish = resolve)));
      begin();
      navigateTo('/likes');
      await wait(FRAMES_MS);
      expect(loader.assign).not.toHaveBeenCalled();

      finish(true);
      await wait(FRAMES_MS);

      expect(loader.assign.mock.calls).toEqual([['/likes']]);
      expect(wasReleased).toBe(false);
    });

    it('自動保存に失敗したら、読み直さずに画面を残す', async () => {
      begin();
      pendingSaves.track(Promise.resolve(false));
      navigateTo('/likes');
      await wait(FRAMES_MS);

      expect(loader.assign).not.toHaveBeenCalled();
      expect(text()).toBe('home /');
    });

    describe('自動保存の途中で戻る操作をしたとき', () => {
      let finish: (isSaved: boolean) => void;
      let removeGuard: () => void;

      beforeEach(async () => {
        window.history.pushState({ key: 'older', index: 0 }, '', '/');
        window.history.pushState({ key: 'settings', index: 1 }, '', '/settings');
        resume();
        await wait(FRAMES_MS);
        pendingSaves.track(new Promise((resolve) => (finish = resolve)));
        removeGuard = leaveGuard.addForReload(() => confirmDialog({ title: '保存', confirmLabel: '移動' }));
        window.history.back();
        await wait(FRAMES_MS);
      });
      afterEach(() => {
        removeGuard();
        finish(true);
      });

      const shownUrl = () => [text(), window.location.pathname, loader.reload.mock.calls.length];

      it('保存が終わるまで元の URL と画面を残し、終わったら戻って読み直す', async () => {
        expect(shownUrl()).toEqual(['settings /settings', '/settings', 0]);

        finish(true);
        await wait(FRAMES_MS * 2);

        expect(shownUrl()).toEqual(['settings /settings', '/', 1]);
      });

      it('保存に失敗したら、元の URL と画面を残す', async () => {
        finish(false);
        await wait(FRAMES_MS * 2);

        expect(shownUrl()).toEqual(['settings /settings', '/settings', 0]);
      });

      it.each([['キャンセル', '/settings', 0], ['移動', '/', 1]])(
        '保存が上限の時間で終わらなければ確認し、「%s」なら URL は %s になる',
        async (label, pathname, reloads) => {
          await wait(2000);
          await answer(label);
          await wait(FRAMES_MS);

          expect(shownUrl()).toEqual(['settings /settings', pathname, reloads]);
        },
      );
    });

    it('破棄を確認した移動では、もう一度警告しない', async () => {
      asks = true;
      begin();
      await wait(FRAMES_MS);
      press('/likes');
      await answer('破棄');

      expect(loader.assign.mock.calls).toEqual([['/likes']]);
      expect(wasReleased).toBe(true);
    });

    it('同じ本文へ移るときも、読み直すと入力が消えるので確認する', async () => {
      asks = true;
      begin('/settings/profile');
      await wait(FRAMES_MS);
      press('/settings');
      await answer('キャンセル');

      expect(loader.assign).not.toHaveBeenCalled();
    });
  });
});
