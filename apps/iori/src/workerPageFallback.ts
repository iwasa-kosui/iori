import type { InstanceSettings } from './domain/instanceSettings/instanceSettings.ts';
import type { MessageKey } from './i18n/messages.ts';
import { createTranslator } from './i18n/translator.ts';
import { layoutStyle, tailwindConfigScript } from './layoutAssets.ts';
import { speculationRulesScript } from './ui/api/speculationRules.ts';
import { renderBottomNav, renderSidebar } from './workerPageNav.tsx';

type WorkerPage = Readonly<{
  entry: string;
  title?: Extract<MessageKey, `pageTitle.${string}`>;
  private?: boolean;
}>;

export type WorkerPageIdentity = Readonly<{
  isLoggedIn: boolean;
  userId?: string;
}>;

const staticPages = new Map<string, WorkerPage>([
  ['/', { entry: 'home' }],
  ['/about', { entry: 'about', title: 'pageTitle.about' }],
  ['/articles', { entry: 'articles', title: 'pageTitle.articles' }],
  ['/bookmarks', { entry: 'bookmarks', title: 'pageTitle.bookmarks', private: true }],
  ['/federated', { entry: 'federatedTimeline', title: 'pageTitle.federatedTimeline', private: true }],
  ['/feeds', { entry: 'blueskyFeeds', title: 'pageTitle.feeds', private: true }],
  ['/follow', { entry: 'follow', title: 'pageTitle.follow' }],
  ['/likes', { entry: 'likedPosts', title: 'pageTitle.likes' }],
  ['/messages', { entry: 'messages', title: 'pageTitle.messages', private: true }],
  ['/notifications', { entry: 'notifications', title: 'pageTitle.notifications' }],
  ['/search', { entry: 'search', title: 'pageTitle.search' }],
  ['/settings', { entry: 'settings', title: 'pageTitle.settings', private: true }],
  ['/settings/passkeys', { entry: 'settingsPasskeys', title: 'pageTitle.settingsPasskeys', private: true }],
  ['/sign-in', { entry: 'signIn', title: 'pageTitle.signIn' }],
  ['/sign-up', { entry: 'signUp', title: 'pageTitle.signUp' }],
]);

const pageForPath = (pathname: string): WorkerPage | undefined => {
  const exact = staticPages.get(pathname);
  if (exact !== undefined) return exact;
  if (/^\/remote-users\/[^/]+\/?$/.test(pathname)) {
    return { entry: 'remoteUser', title: 'pageTitle.profile' };
  }
  if (/^\/messages\/fediverse\/[^/]+\/?$/.test(pathname) || /^\/messages\/(?!fediverse\/?$)[^/]+\/?$/.test(pathname)) {
    return { entry: 'messages', title: 'pageTitle.messages', private: true };
  }
  if (/^\/bluesky\/profile\/[^/]+\/?$/.test(pathname)) {
    return { entry: 'blueskyProfile', title: 'pageTitle.blueskyProfile', private: true };
  }
  if (/^\/(?:users\/[^/]+\/)?posts\/[^/]+\/?$/.test(pathname)) {
    return { entry: 'localPost', title: 'pageTitle.post' };
  }
  if (/^\/users\/[^/]+\/articles\/[^/]+\/?$/.test(pathname) || /^\/articles\/[^/]+\/?$/.test(pathname)) {
    return { entry: 'articleDetail', title: 'pageTitle.article' };
  }
  if (/^\/users\/[^/]+\/?$/.test(pathname)) {
    return { entry: 'localUser', title: 'pageTitle.profile' };
  }
  if (/^\/bluesky\/profile\/did:[a-z]+:[^/]+\/post\/[^/]+\/?$/.test(pathname)) {
    return { entry: 'blueskyPost', title: 'pageTitle.blueskyPost', private: true };
  }
  return undefined;
};

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export const createWorkerPageFallback = async (
  request: Request,
  identity: WorkerPageIdentity | undefined,
  loadSettings: () => Promise<InstanceSettings>,
): Promise<Response | undefined> => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
  const page = pageForPath(new URL(request.url).pathname);
  if (page === undefined) return undefined;
  const isLoggedIn = identity?.isLoggedIn ?? /(?:^|;\s*)sessionId=/.test(request.headers.get('Cookie') ?? '');
  if (page.private === true && !isLoggedIn) {
    return new Response(null, { status: 302, headers: { Location: '/sign-in', 'Cache-Control': 'no-store' } });
  }
  const settings = await loadSettings();
  const t = createTranslator(settings.locale);
  const title = page.title === undefined ? settings.siteName : `${t(page.title)} | ${settings.siteName}`;
  const description = settings.siteDescription === '' ? settings.siteName : settings.siteDescription;
  const pathname = new URL(request.url).pathname;
  const [sidebar, bottomNav] = isLoggedIn
    ? await Promise.all([
      renderSidebar(isLoggedIn, settings.locale, pathname, settings.siteName),
      renderBottomNav(isLoggedIn, settings.locale, pathname),
    ])
    : ['', ''];
  // ログインと登録は画面側が小さい面を1枚持つので、本文の面は作らない
  const isAuthForm = page.entry === 'signIn' || page.entry === 'signUp';
  const html = `<!doctype html>
<html lang="${settings.locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="color-scheme" content="light dark">
    <link rel="icon" href="/favicon.ico">
    <link rel="manifest" href="/manifest.json">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <meta name="apple-mobile-web-app-title" content="${escapeHtml(settings.siteName)}">
    <link rel="apple-touch-icon" href="/icon-192.png">
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#161616" media="(prefers-color-scheme: dark)">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">${
    page.private === true ? '\n    <meta name="robots" content="noindex">' : ''
  }
    <script src="https://cdn.tailwindcss.com"></script>
    <style>${layoutStyle}</style>
    <script>${tailwindConfigScript}</script>
    ${speculationRulesScript()}
    <script type="module" src="/static/${page.entry}.js"></script>
    <script type="module" src="/static/navPrefetch.js"></script>
    <script type="module" src="/static/notificationBadge.js"></script>
  </head>
  <body class="min-h-screen bg-canvas text-ink md:bg-page ${
    isLoggedIn ? 'pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-[60px] lg:pl-[216px]' : ''
  }">
    ${sidebar}
    <main class="relative ${
    isAuthForm
      ? 'md:flex md:min-h-screen md:items-center'
      : `md:my-3 md:mr-3 md:min-h-[calc(100vh-1.5rem)] md:rounded-panel md:border md:border-line md:bg-canvas ${
        isLoggedIn ? '' : 'md:ml-3'
      }`
  }">
      <div id="root" class="mx-auto flex h-full w-full flex-col px-4 py-4 md:px-8 md:py-6 ${
    page.entry === 'settings' ? 'max-w-4xl' : 'max-w-2xl'
  }" data-is-logged-in="${String(isLoggedIn)}" data-user-id="${escapeHtml(identity?.userId ?? '')}" data-site-name="${
    escapeHtml(settings.siteName)
  }" data-locale="${settings.locale}" data-time-zone="${escapeHtml(settings.timeZone)}"></div>
    </main>
    ${bottomNav}
  </body>
</html>`;
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store',
      ...(page.private === true ? { 'X-Robots-Tag': 'noindex' } : {}),
      // no-referrer だと登録フォームの POST が Origin: null になり、同一オリジンの検査で拒否される
      ...(new URL(request.url).pathname === '/sign-up' ? { 'Referrer-Policy': 'same-origin' } : {}),
    },
  });
};
