import type { InstanceSettings } from './domain/instanceSettings/instanceSettings.ts';
import { createTranslator } from './i18n/translator.ts';
import { stylesheetLinkTag } from './stylesheet.ts';
import { speculationRulesScript } from './ui/api/speculationRules.ts';
import { bodyClassOf, isInPageScreen, routeOfPath, shellClassOf, titleOf } from './ui/router/routes.ts';
import { renderBottomNav, renderSidebar } from './workerPageNav.tsx';

export type WorkerPageIdentity = Readonly<{
  isLoggedIn: boolean;
  userId?: string;
}>;

/** 画面内の移動。build は、新しい版の配備を画面が見つけるために渡す */
export type ClientNav = Readonly<{ isEnabled: boolean; loadBuild: () => Promise<string | undefined> }>;

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export const createWorkerPageFallback = async (
  request: Request,
  identity: WorkerPageIdentity | undefined,
  loadSettings: () => Promise<InstanceSettings>,
  loadStylesheetHref: () => Promise<string>,
  clientNav: ClientNav = { isEnabled: false, loadBuild: async () => undefined },
): Promise<Response | undefined> => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
  // パスキーの画面はアカウントの画面に統合した。以前の URL を開けるようにする
  if (/^\/settings\/passkeys\/?$/.test(new URL(request.url).pathname)) {
    return new Response(null, { status: 302, headers: { Location: '/settings/account', 'Cache-Control': 'no-store' } });
  }
  const route = routeOfPath(new URL(request.url).pathname);
  if (route === undefined) return undefined;
  const isLoggedIn = identity?.isLoggedIn ?? /(?:^|;\s*)sessionId=/.test(request.headers.get('Cookie') ?? '');
  if (route.access === 'signedIn' && !isLoggedIn) {
    return new Response(null, { status: 302, headers: { Location: '/sign-in', 'Cache-Control': 'no-store' } });
  }
  const isInPage = clientNav.isEnabled && isInPageScreen(route.screen);
  const [settings, stylesheetHref, build] = await Promise.all([
    loadSettings(),
    loadStylesheetHref(),
    isInPage ? clientNav.loadBuild() : undefined,
  ]);
  const t = createTranslator(settings.locale);
  const title = titleOf(route, t, settings.siteName);
  const description = settings.siteDescription === '' ? settings.siteName : settings.siteDescription;
  const pathname = new URL(request.url).pathname;
  const [sidebar, bottomNav] = isLoggedIn
    ? await Promise.all([
      renderSidebar(isLoggedIn, settings.locale, pathname, settings.siteName),
      renderBottomNav(isLoggedIn, settings.locale, pathname),
    ])
    : ['', ''];
  const bodyClass = bodyClassOf(route);
  const html = `<!doctype html>
<html lang="${settings.locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="color-scheme" content="light dark">
    ${stylesheetLinkTag(stylesheetHref)}
    <link rel="icon" href="/favicon.ico">
    <link rel="manifest" href="/manifest.json">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <meta name="apple-mobile-web-app-title" content="${escapeHtml(settings.siteName)}">
    <link rel="apple-touch-icon" href="/icon-192.png">
    <meta name="theme-color" content="#f5f0e7" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#1b1613" media="(prefers-color-scheme: dark)">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">${
    route.access === 'signedIn' ? '\n    <meta name="robots" content="noindex">' : ''
  }
    ${
    isInPage ? '' : `${speculationRulesScript()}\n    `
  }<script type="module" src="/static/${route.screen}.js"></script>
    <script type="module" src="/static/navPrefetch.js"></script>
    <script type="module" src="/static/notificationBadge.js"></script>
    <script type="module" src="/static/glassBend.js"></script>
    <script type="module" src="/static/shortcuts.js"></script>
  </head>
  <body${bodyClass === undefined ? '' : ` class="${bodyClass}"`}>
    <div class="${shellClassOf(route, isLoggedIn)}">
      ${sidebar}
      <main>
        <div id="root" class="flex h-full flex-col" data-is-logged-in="${String(isLoggedIn)}" data-user-id="${
    escapeHtml(identity?.userId ?? '')
  }" data-site-name="${escapeHtml(settings.siteName)}" data-locale="${settings.locale}" data-time-zone="${
    escapeHtml(settings.timeZone)
  }"${
    isInPage ? ` data-client-nav="enabled"${build === undefined ? '' : ` data-build="${escapeHtml(build)}"`}` : ''
  }></div>
      </main>
    </div>
    ${bottomNav}
  </body>
</html>`;
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store',
      ...(route.access === 'signedIn' ? { 'X-Robots-Tag': 'noindex' } : {}),
      // no-referrer だと登録フォームの POST が Origin: null になり、同一オリジンの検査で拒否される
      ...(new URL(request.url).pathname === '/sign-up' ? { 'Referrer-Policy': 'same-origin' } : {}),
    },
  });
};
