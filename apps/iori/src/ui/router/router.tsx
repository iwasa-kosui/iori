import type { Child } from 'hono/jsx';
import { useLayoutEffect } from 'hono/jsx';
import { flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';

import { screenNamesOf } from '../../i18n/screenNames.ts';
import { readIsLoggedIn, readSaveData } from '../api/navPrefetch.ts';
import { SCREEN_POSITIONS_KEY } from '../api/responseCache.ts';
import { readSiteName } from '../api/siteName.ts';
import { showToast } from '../components/toast.ts';
import { listNavigator } from '../keyboard/keyboard.ts';
import { createBuildCheck, fetchClientBuild } from './clientBuild.ts';
import { HistoryEntry, newEntryKey } from './historyEntry.ts';
import { type InPageScreen, screenNameOf, titleOf } from './inPageRoutes.ts';
import { leaveGuard } from './leaveGuard.ts';
import { messagesAccess } from './messagesAccess.ts';
import { NAVIGATED_EVENT, needsFullLoad, requireFullLoad, sameScreenPress, setInPageNavigator } from './navigate.ts';
import {
  decideLink,
  decideMove,
  decidePop,
  type LinkDecision,
  losesInput,
  ScreenTarget,
  type Viewer,
} from './navigation.ts';
import { applyFrame, markCurrentNav } from './pageFrame.ts';
import { pendingSaves } from './pendingSaves.ts';
import { takeReload } from './reloadLimit.ts';
import { announceScreen, prepareAnnouncer } from './screenAnnouncer.ts';
import { ScreenFailure, ScreenPlaceholder } from './ScreenFallback.tsx';
import type { Screen, ScreenModules } from './screenModules.ts';
import {
  capturePosition,
  findOrigin,
  keepHashPosition,
  keepPosition,
  type LinkOrigin,
  originOf,
  type ScreenPosition,
  ScreenPositions,
} from './screenPosition.ts';
import {
  pushHistoryEntry,
  readHistoryEntry,
  replaceScreenUrl,
  watchScreenUrl,
  writeHistoryEntry,
} from './screenUrl.ts';
import { onShownDataCleared } from './shownData.ts';
import { ScreenPath } from './useScreenState.ts';

/** 操作から 100ms 以内に場所取りが見えるように、描画の時間を除いた長さにする */
const PLACEHOLDER_DELAY_MS = 50;
const PREFETCH_DELAY_MS = 1500;
/** 自動保存の応答を待つ上限。過ぎたら、離脱の警告に任せる */
const SAVE_LIMIT_MS = 2000;
/** 下部メニューの画面。押される前に読んでおく */
const SIGNED_IN_PREFETCHED: readonly InPageScreen[] = [
  'home',
  'localPost',
  'notifications',
  'messages',
  'search',
  'settings',
  'remoteUser',
  'localUser',
  'blueskyPost',
  'blueskyProfile',
];
const SIGNED_OUT_PREFETCHED: readonly InPageScreen[] = [
  'home',
  'localPost',
  'localUser',
  'remoteUser',
  'articleDetail',
];

type View =
  | Readonly<{ kind: 'screen'; Screen: Screen }>
  | Readonly<{ kind: 'waiting' }>
  | Readonly<{ kind: 'failed'; message: string; onRetry: () => void }>;

/** 表示中の画面 */
type Shown = Readonly<{ target: ScreenTarget; entry: HistoryEntry; mountKey: string; view: View }>;

type Move = Readonly<{
  target: ScreenTarget;
  history: 'push' | 'replace' | 'pop' | 'keep';
  origin?: LinkOrigin | undefined;
  /** 入力した内容の破棄を、利用者が確認した */
  isConfirmed?: boolean;
  /** 自動保存を待った後か */
  isSettled?: boolean;
}>;

const LayoutHook = ({ id, run }: Readonly<{ id: number; run: () => void }>) => {
  useLayoutEffect(run, [id]);
  return null;
};

const contentOf = ({ view, target, mountKey }: Shown, name: string): Child => {
  switch (view.kind) {
    case 'screen':
      return <view.Screen key={mountKey} pathname={target.pathname} />;
    case 'waiting':
      return <ScreenPlaceholder key={mountKey} screen={target.screen} name={name} />;
    case 'failed':
      return <ScreenFailure key={mountKey} name={name} message={view.message} onRetry={view.onRetry} />;
  }
};

/** 文書の読み直し。画面内で移れないときに使う */
export type DocumentLoader = Readonly<Record<'assign' | 'replace', (url: string) => void> & { reload: () => void }>;

const browserLoader: DocumentLoader = {
  assign: (url) => window.location.assign(url),
  replace: (url) => window.location.replace(url),
  reload: () => window.location.reload(),
};

/** 同じ URL を location.assign に渡すと、'#' への移動とみなされて読み直さない */
const loadFully = (loader: DocumentLoader, url: string, isReplacing: boolean): void => {
  const next = new URL(url, window.location.href);
  if (next.pathname === window.location.pathname && next.search === window.location.search) {
    if (next.href !== window.location.href) replaceScreenUrl(url);
    loader.reload();
  } else if (isReplacing) loader.replace(url);
  else loader.assign(url);
};

/** 付けたままにすると、本文の余白を押すたびにフォーカスが移る */
const takeFocusOnce = (element: HTMLElement): void => {
  element.tabIndex = -1;
  element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true });
};

const readPositions = (): ScreenPositions => {
  try {
    return ScreenPositions.parse(sessionStorage.getItem(SCREEN_POSITIONS_KEY));
  } catch {
    return ScreenPositions.empty;
  }
};

const writePositions = (positions: ScreenPositions): void => {
  try {
    sessionStorage.setItem(SCREEN_POSITIONS_KEY, ScreenPositions.serialize(positions));
  } catch {
    return;
  }
};

const whenIdle = (run: () => void): void => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run);
  else setTimeout(run);
};

/** 始められない URL のときは undefined、始めたら止める関数を返す */
export const startRouter = (
  modules: ScreenModules,
  loader: DocumentLoader = browserLoader,
): (() => void) | undefined => {
  const host = document.getElementById('root')!;
  const main = document.querySelector<HTMLElement>('main');
  const isLoggedIn = readIsLoggedIn(document);
  const viewer = (): Viewer => ({ isLoggedIn, canOpenMessages: messagesAccess.isAllowed() });
  // サーバーが画面の HTML を返したので、メッセージも開ける
  const first = ScreenTarget.of(window.location.href, window.location.href, { isLoggedIn, canOpenMessages: true });
  const FirstScreen = first === undefined ? undefined : modules.loaded(first.screen);
  if (first === undefined || FirstScreen === undefined) return undefined;
  if (first.screen === 'messages') messagesAccess.set(true);

  const root = createRoot(host);
  const t = screenNamesOf(host.dataset.locale);
  const abort = new AbortController();
  const { signal } = abort;
  let mounts = 0;
  let renders = 0;
  let arrived = 0;
  /** 最後に始めた移動。先に始めた移動の画面が後から届いても、表示しない */
  let latestMove = 0;
  let positions = readPositions();
  let stopKeeping: () => void = () => {};
  /** 確認が済んだ、戻る・進むの行き先 */
  let allowedKey: string | undefined;
  let isReturning = false;
  let hadKeyboard = false;

  const restoredEntry = readHistoryEntry();
  let shown: Shown = {
    target: first,
    entry: restoredEntry ?? HistoryEntry.first(newEntryKey()),
    mountKey: `${first.screenKey}#0`,
    view: { kind: 'screen', Screen: FirstScreen },
  };
  if (restoredEntry === undefined) writeHistoryEntry(shown.entry);

  const loadAfterSaves = async (
    { target, isConfirmed, isSettled }: Move,
    { isReplacing, staysOnFailure = false }: Readonly<{ isReplacing: boolean; staysOnFailure?: boolean }>,
  ) => {
    const id = latestMove;
    const outcome = isSettled === true ? 'saved' : await pendingSaves.settle(SAVE_LIMIT_MS);
    if (id !== latestMove || signal.aborted || (staysOnFailure && outcome === 'failed')) return;
    if (isConfirmed === true) leaveGuard.release();
    loadFully(loader, target.url, isReplacing);
  };

  /** ログイン中のホームは、読んでいる位置を自分で残す */
  const keepsOwnPosition = (target: ScreenTarget) => isLoggedIn && target.screen === 'home';

  const savePosition = (origin?: LinkOrigin) => {
    if (shown.view.kind !== 'screen') return;
    const position: ScreenPosition = keepsOwnPosition(shown.target) ? { y: 0, anchor: undefined } : capturePosition();
    positions = ScreenPositions.save(positions, shown.entry.key, { ...position, origin });
  };

  const treeOf = (current: Shown, onLand: () => void) => {
    renders += 1;
    const id = renders;
    return (
      <ScreenPath.Provider value={current.target.pathname}>
        <LayoutHook key='land' id={id} run={onLand} />
        {contentOf(current, screenNameOf(current.target, t))}
        <LayoutHook
          key='arrive'
          id={id}
          run={() => {
            arrived = id;
          }}
        />
      </ScreenPath.Provider>
    );
  };

  /** 前の画面を外した後、次の画面が読み位置を合わせる前に動く */
  const land = () => {
    applyFrame(shown.target.route, isLoggedIn);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const render = (): boolean => {
    try {
      flushSync(() => root.render(treeOf(shown, land)));
    } catch (error) {
      console.error('Failed to render the screen:', error);
      return false;
    }
    // hono は描画中の例外を握りつぶし、前の画面を残す
    return arrived === renders;
  };

  const place = ({ target, history }: Move) => {
    stopKeeping();
    stopKeeping = () => {};
    if (shown.view.kind !== 'screen') return;
    if (history === 'pop') {
      const position = positions.get(shown.entry.key);
      if (position !== undefined && !keepsOwnPosition(target)) stopKeeping = keepPosition(position);
    } else if (target.hash !== '') stopKeeping = keepHashPosition(target.hash);
  };

  const moveFocus = ({ target, history }: Move) => {
    if (history === 'keep' || target.hash !== '') return;
    const origin = history === 'pop' ? positions.get(shown.entry.key)?.origin : undefined;
    const next = (origin === undefined ? undefined : findOrigin(origin)) ?? main;
    if (next === null || next === undefined) return;
    if (next === main) takeFocusOnce(main);
    next.focus({ preventScroll: true, focusVisible: hadKeyboard } as FocusOptions);
  };

  const commit = (move: Move, view: View) => {
    const { target, history } = move;
    const isSame = shown.target.screenKey === target.screenKey && history === 'keep';
    if (!isSame) savePosition(move.origin);
    stopKeeping();
    if (history === 'push') {
      try {
        pushHistoryEntry(readHistoryEntry() ?? shown.entry, target.url);
      } catch {
        // Safari は、短い時間に多く足すと例外を出す
        void loadAfterSaves(move, { isReplacing: false });
        return;
      }
    } else if (history !== 'pop' && target.url !== locationUrl()) replaceScreenUrl(target.url);
    const entry = readHistoryEntry() ?? HistoryEntry.next(shown.entry, newEntryKey());
    const keepsMounted = history !== 'keep' && view.kind === 'screen' && shown.view.kind === 'screen'
      && ScreenTarget.keepsMounted(shown.target, target);
    if (!keepsMounted) mounts += 1;
    shown = { target, entry, view, mountKey: keepsMounted ? shown.mountKey : `${target.screenKey}#${mounts}` };
    listNavigator().clear();
    document.title = titleOf(target.route, t, readSiteName(document, window.location.host));
    // 同じ値でも代入すると、文書全体の配置を計算し直す
    const { locale } = host.dataset;
    if (locale !== undefined && document.documentElement.lang !== locale) document.documentElement.lang = locale;
    if (!render()) {
      void loadAfterSaves(move, { isReplacing: true });
      return;
    }
    markCurrentNav(target.pathname);
    place(move);
    moveFocus(move);
    if (view.kind === 'screen') {
      announceScreen(screenNameOf(target, t));
      window.dispatchEvent(new Event(NAVIGATED_EVENT));
      void checkBuild();
    }
  };

  const locationUrl = () => `${window.location.pathname}${window.location.search}${window.location.hash}`;

  const recover = async (move: Move, isCommitted: boolean, isLatest: () => boolean) => {
    const build = await fetchClientBuild();
    if (!isLatest()) return;
    const again: Move = { target: move.target, history: 'keep' };
    // 一度場所取りを出すか URL が変わった後は、前の画面へは戻さない
    const next: Move = isCommitted ? again : move;
    if (build.kind === 'unreachable') {
      if (!isCommitted && move.history !== 'pop') {
        markCurrentNav(shown.target.pathname);
        showToast('通信に失敗しました。もう一度お試しください', 'error');
        return;
      }
      commit(next, {
        kind: 'failed',
        message: '通信に失敗しました。もう一度お試しください',
        onRetry: () => void open(again),
      });
      return;
    }
    if (takeReload(new URL(move.target.url, window.location.href).href)) {
      await loadAfterSaves(move, { isReplacing: isCommitted || move.history !== 'push' });
      return;
    }
    commit(next, { kind: 'failed', message: '画面を読み込めませんでした', onRetry: () => loader.reload() });
  };

  const open = async (move: Move): Promise<void> => {
    latestMove += 1;
    const id = latestMove;
    const isLatest = () => id === latestMove && !signal.aborted;
    const { screen, pathname } = move.target;
    if (needsFullLoad()) {
      // 戻る・進むでは URL がもう変わっているので、残せない
      await loadAfterSaves(move, { isReplacing: move.history !== 'push', staysOnFailure: move.history !== 'pop' });
      return;
    }
    const ready = modules.loaded(screen);
    if (ready !== undefined) {
      commit(move, { kind: 'screen', Screen: ready });
      return;
    }
    markCurrentNav(pathname);
    let isCommitted = false;
    const timer = setTimeout(() => {
      if (!isLatest()) return;
      isCommitted = true;
      commit(move, { kind: 'waiting' });
    }, PLACEHOLDER_DELAY_MS);
    try {
      const Loaded = await modules.load(screen);
      clearTimeout(timer);
      if (!isLatest()) return;
      const view: View = { kind: 'screen', Screen: Loaded };
      if (!isCommitted) {
        commit(move, view);
        return;
      }
      showLoaded(move, view);
    } catch (error) {
      clearTimeout(timer);
      if (!isLatest()) return;
      console.error('Failed to load the screen:', error);
      await recover(move, isCommitted, isLatest);
    }
  };

  /** 場所取りを出した後に届いた画面を出す。履歴はもう進めてある */
  const showLoaded = (move: Move, view: View) => {
    commit({ ...move, history: 'keep' }, view);
    place(move);
    moveFocus(move);
  };

  const confirmLeaving = async (): Promise<boolean> => {
    latestMove += 1;
    const id = latestMove;
    const isConfirmed = await leaveGuard.confirm();
    return isConfirmed && id === latestMove && !signal.aborted;
  };

  const needsConfirmation = (target: ScreenTarget, reopens = false): boolean =>
    leaveGuard.isActive() && losesInput(shown.target, target, reopens || needsFullLoad());

  const start = async (move: Move): Promise<void> => {
    if (!needsConfirmation(move.target, move.history === 'keep')) {
      await open(move);
      return;
    }
    if (await confirmLeaving()) await open({ ...move, isConfirmed: true });
  };

  const follow = (decision: LinkDecision, history: 'push' | 'replace', origin?: LinkOrigin): boolean => {
    if (decision.kind === 'browser') return false;
    if (decision.kind === 'move') {
      void start({ target: decision.target, history, origin });
      return true;
    }
    const press = sameScreenPress();
    if (press === undefined) {
      void start({ target: decision.target, history: 'keep' });
      return true;
    }
    latestMove += 1;
    markCurrentNav(shown.target.pathname);
    press();
    return true;
  };

  const onLinkClick = (event: MouseEvent) => {
    const link = event.currentTarget as HTMLAnchorElement;
    const decision = decideLink({
      href: link.href,
      linkTarget: link.target,
      isDownload: link.hasAttribute('download'),
      button: event.button,
      hasModifier: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      isPrevented: event.defaultPrevented,
      currentHref: window.location.href,
      viewer: viewer(),
    });
    if (follow(decision, 'push', originOf(link))) event.preventDefault();
  };

  const linkOf = (event: Event): HTMLAnchorElement | undefined => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    return link instanceof HTMLAnchorElement ? link : undefined;
  };

  const prepare = (event: Event) => {
    const link = linkOf(event);
    const target = link === undefined ? undefined : ScreenTarget.of(link.href, window.location.href, viewer());
    if (target === undefined || modules.loaded(target.screen) !== undefined || readSaveData(navigator)) return;
    modules.load(target.screen).catch(() => {});
  };

  const needsSaves = (): boolean => needsFullLoad() && pendingSaves.isActive();

  const canReload = async (): Promise<boolean> => {
    if (!needsSaves()) return true;
    latestMove += 1;
    const id = latestMove;
    const outcome = await pendingSaves.settle(SAVE_LIMIT_MS);
    if (id !== latestMove || signal.aborted || outcome === 'failed') return false;
    if (outcome === 'saved') return true;
    const isConfirmed = await leaveGuard.confirmReload();
    if (!isConfirmed || id !== latestMove || signal.aborted) return false;
    leaveGuard.release();
    return true;
  };

  /** 元の履歴へ戻して確かめ、よければもう一度移る */
  const checkBeforePop = async (entry: HistoryEntry, stepsBack: number, check: () => Promise<boolean>) => {
    isReturning = true;
    window.history.go(stepsBack);
    if (!await check()) return;
    allowedKey = entry.key;
    window.history.go(-stepsBack);
  };

  const onPopState = () => {
    const entry = readHistoryEntry();
    const target = ScreenTarget.of(window.location.href, window.location.href, viewer());
    const isAllowed = allowedKey !== undefined && entry?.key === allowedKey;
    const decision = decidePop({
      shown,
      entry,
      target,
      needsConfirmation: target !== undefined && !isAllowed && needsConfirmation(target),
      needsSaves: !isAllowed && needsSaves(),
    });
    switch (decision.kind) {
      case 'settled':
        // 確認のために戻したときは、確認を続ける
        if (isReturning) isReturning = false;
        else latestMove += 1;
        if (shown.view.kind === 'screen') markCurrentNav(shown.target.pathname);
        return;
      case 'reload':
        loader.reload();
        return;
      case 'adopt':
        shown = {
          ...shown,
          entry: HistoryEntry.next(shown.entry, newEntryKey()),
          target: target ?? shown.target,
        };
        writeHistoryEntry(shown.entry);
        return;
      case 'ask':
        void checkBeforePop(
          decision.entry,
          decision.stepsBack,
          async () => await confirmLeaving() && await canReload(),
        );
        return;
      case 'saveFirst':
        void checkBeforePop(decision.entry, decision.stepsBack, canReload);
        return;
      case 'withinScreen': {
        if (shown.view.kind !== 'screen') {
          void open({ target: decision.target, history: 'pop' });
          return;
        }
        latestMove += 1;
        savePosition();
        stopKeeping();
        shown = { ...shown, entry: decision.entry, target: decision.target };
        markCurrentNav(shown.target.pathname);
        const position = positions.get(decision.entry.key);
        if (position === undefined || keepsOwnPosition(decision.target)) return;
        // 画面が、この後の popstate の処理で中身を替える
        queueMicrotask(() => {
          if (shown.entry.key === decision.entry.key) stopKeeping = keepPosition(position);
        });
        return;
      }
      case 'move':
        allowedKey = undefined;
        void open({ target: decision.target, history: 'pop', isConfirmed: isAllowed, isSettled: isAllowed });
    }
  };

  const checkBuild = createBuildCheck({ loadedVersion: host.dataset.build, onNewBuild: requireFullLoad });

  const prefetch = () => {
    const screens = isLoggedIn ? SIGNED_IN_PREFETCHED : SIGNED_OUT_PREFETCHED;
    const next = screens.find((screen) =>
      modules.loaded(screen) === undefined && (screen !== 'messages' || messagesAccess.isAllowed())
    );
    if (next === undefined || signal.aborted || readSaveData(navigator)) return;
    whenIdle(() => {
      if (signal.aborted) return;
      modules.load(next).then(prefetch, () => {});
    });
  };

  history.scrollRestoration = 'manual';
  prepareAnnouncer();
  root.render(treeOf(shown, () => {}));
  const stopWatchingUrl = watchScreenUrl({
    beforePush: savePosition,
    afterPush: (entry) => {
      const target = ScreenTarget.of(window.location.href, window.location.href, viewer()) ?? shown.target;
      shown = { ...shown, entry, target };
    },
  });
  const unsetNavigator = setInPageNavigator({
    move: (url, history) => follow(decideMove(url, window.location.href, viewer()), history),
  });
  let isDiscarded = false;
  const stopWatchingClear = onShownDataCleared(() => {
    positions = ScreenPositions.empty;
    isDiscarded = true;
  });
  const restored = restoredEntry === undefined || keepsOwnPosition(first)
    ? undefined
    : positions.get(restoredEntry.key);
  if (restored !== undefined) stopKeeping = keepPosition(restored);

  const { capture, passive } = { capture: { signal, capture: true }, passive: { signal, passive: true } } as const;
  document.addEventListener('click', (event) => {
    // 投稿やメニューは document まで伝えない。リンク自身で、ほかの処理の後に判定する
    linkOf(event)?.addEventListener('click', onLinkClick, { once: true });
  }, capture);
  document.addEventListener('pointerover', prepare, passive);
  document.addEventListener('touchstart', prepare, passive);
  window.addEventListener('keydown', () => {
    hadKeyboard = true;
  }, capture);
  window.addEventListener('pointerdown', () => {
    hadKeyboard = false;
  }, capture);
  window.addEventListener('popstate', onPopState, { signal });
  window.addEventListener('pagehide', () => {
    if (isDiscarded) return;
    savePosition(positions.get(shown.entry.key)?.origin);
    writePositions(positions);
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkBuild();
  }, { signal });
  const prefetchTimer = setTimeout(prefetch, PREFETCH_DELAY_MS);

  return () => {
    abort.abort();
    clearTimeout(prefetchTimer);
    stopKeeping();
    stopWatchingUrl();
    stopWatchingClear();
    unsetNavigator();
    root.unmount();
  };
};
