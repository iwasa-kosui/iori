import { DEFAULT_SETTINGS_PAGE, settingsPageOfPath } from '../components/settings/settingsPages.ts';
import type { HistoryEntry } from './historyEntry.ts';
import { inPageRouteOfPath, type InPageScreen, isInPageScreen, type ScreenRoute } from './inPageRoutes.ts';

/** HTML を取り直さずに移れる行き先 */
export type ScreenTarget = Readonly<{
  /** パスから後ろの URL */
  url: string;
  pathname: string;
  hash: string;
  route: ScreenRoute;
  screen: InPageScreen;
  /** 同じ値の URL の間では、画面を作り直さない */
  screenKey: string;
}>;

/** 画面を見ている人。canOpenMessages が false なら、メッセージはサーバーの応答に任せる */
export type Viewer = Readonly<{ isLoggedIn: boolean; canOpenMessages: boolean }>;

const canOpen = ({ access, screen }: ScreenRoute, { isLoggedIn, canOpenMessages }: Viewer): boolean =>
  (access === 'public' || isLoggedIn) && (screen !== 'messages' || canOpenMessages);

const screenKeyOf = (screen: InPageScreen, { pathname, searchParams }: URL): string => {
  if (screen === 'settings') return 'settings';
  // 記事の一覧は、だれの記事かを開いたときにだけ読む
  return screen === 'articles' ? `${pathname}?author=${searchParams.get('author') ?? ''}` : pathname;
};

export const ScreenTarget = {
  of: (href: string, base: string, viewer: Viewer): ScreenTarget | undefined => {
    if (!URL.canParse(href, base)) return undefined;
    const url = new URL(href, base);
    if (url.origin !== new URL(base).origin) return undefined;
    const route = inPageRouteOfPath(url.pathname);
    if (route === undefined || !isInPageScreen(route.screen)) return undefined;
    if (!canOpen(route, viewer)) return undefined;
    return {
      url: `${url.pathname}${url.search}${url.hash}`,
      pathname: url.pathname,
      hash: url.hash,
      route,
      screen: route.screen,
      screenKey: screenKeyOf(route.screen, url),
    };
  },
  /** 設定のメニューは、設定の中で移っても残す */
  keepsMounted: (from: ScreenTarget, to: ScreenTarget): boolean =>
    from.screen === 'settings' && to.screen === 'settings',
} as const;

const settingsBodyOf = ({ pathname }: ScreenTarget) => settingsPageOfPath(pathname) ?? DEFAULT_SETTINGS_PAGE;

/** 移ると、入力した内容が消えるか。reopens は、同じ本文でも作り直す移動 */
export const losesInput = (from: ScreenTarget, to: ScreenTarget, reopens: boolean): boolean =>
  reopens || !ScreenTarget.keepsMounted(from, to) || settingsBodyOf(from) !== settingsBodyOf(to);

export type LinkPress = Readonly<{
  href: string;
  linkTarget: string;
  isDownload: boolean;
  button: number;
  hasModifier: boolean;
  isPrevented: boolean;
  currentHref: string;
  viewer: Viewer;
}>;

export type LinkDecision =
  | Readonly<{ kind: 'browser' }>
  /** 表示中の画面のリンクを押した。先頭へ移して更新する */
  | Readonly<{ kind: 'sameScreen'; target: ScreenTarget }>
  | Readonly<{ kind: 'move'; target: ScreenTarget }>;

const BROWSER: LinkDecision = { kind: 'browser' };

export const decideMove = (href: string, currentHref: string, viewer: Viewer): LinkDecision => {
  const target = ScreenTarget.of(href, currentHref, viewer);
  if (target === undefined) return BROWSER;
  const next = new URL(href, currentHref);
  const current = new URL(currentHref);
  if (next.pathname !== current.pathname || next.search !== current.search) return { kind: 'move', target };
  return next.hash === '' ? { kind: 'sameScreen', target } : BROWSER;
};

export const decideLink = (press: LinkPress): LinkDecision => {
  if (press.isPrevented || press.button !== 0 || press.hasModifier || press.isDownload) return BROWSER;
  if (press.linkTarget !== '' && press.linkTarget !== '_self') return BROWSER;
  return decideMove(press.href, press.currentHref, press.viewer);
};

export type PopDecision =
  /** '#…' への移動などで、ブラウザーが目印の無い履歴を足した */
  | Readonly<{ kind: 'adopt' }>
  /** 表示中の履歴に戻った */
  | Readonly<{ kind: 'settled' }>
  | Readonly<{ kind: 'reload' }>
  /** 同じ画面の中の移動。中身は画面が URL を読んで替える */
  | Readonly<{ kind: 'withinScreen'; target: ScreenTarget; entry: HistoryEntry }>
  /** popstate は取り消せないので、いったん元の履歴へ戻してから確認する */
  | Readonly<{ kind: 'ask'; entry: HistoryEntry; stepsBack: number }>
  /** 元の履歴へ戻し、自動保存を待ってから移る。先に URL が変わると、離脱をやめたときに画面と食い違う */
  | Readonly<{ kind: 'saveFirst'; entry: HistoryEntry; stepsBack: number }>
  | Readonly<{ kind: 'move'; target: ScreenTarget; entry: HistoryEntry }>;

export const decidePop = (
  { shown, entry, target, needsConfirmation, needsSaves }: Readonly<{
    shown: Readonly<{ target: ScreenTarget; entry: HistoryEntry }>;
    entry: HistoryEntry | undefined;
    target: ScreenTarget | undefined;
    needsConfirmation: boolean;
    /** 読み直す移動で、自動保存が終わっていない */
    needsSaves: boolean;
  }>,
): PopDecision => {
  if (entry?.key === shown.entry.key) return { kind: 'settled' };
  if (target === undefined) return { kind: 'reload' };
  if (entry === undefined) return { kind: 'adopt' };
  if (target.screenKey === shown.target.screenKey && target.pathname === shown.target.pathname) {
    return { kind: 'withinScreen', target, entry };
  }
  const stepsBack = shown.entry.index - entry.index;
  if (stepsBack === 0 || !(needsConfirmation || needsSaves)) return { kind: 'move', target, entry };
  return { kind: needsConfirmation ? 'ask' : 'saveFirst', entry, stepsBack };
};
