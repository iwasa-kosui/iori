import { inPageRouteOfPath, publicScreen, type ScreenRoute, signedInScreen } from './inPageRoutes.ts';

export * from './inPageRoutes.ts';

const messagesRoute = signedInScreen('messages', 'pageTitle.messages');

const exactRoutes: ReadonlyMap<string, ScreenRoute> = new Map([
  ['/about', publicScreen('about', 'pageTitle.about')],
  ['/follow', publicScreen('follow', 'pageTitle.follow')],
  ['/messages', messagesRoute],
  ['/sign-in', publicScreen('signIn', 'pageTitle.signIn')],
  ['/sign-up', publicScreen('signUp', 'pageTitle.signUp')],
]);

const patternRoutes: readonly (readonly [RegExp, ScreenRoute])[] = [
  [/^\/remote-users\/[^/]+\/?$/, publicScreen('remoteUser', 'pageTitle.profile')],
  [/^\/messages\/fediverse\/[^/]+\/?$/, messagesRoute],
  [/^\/messages\/(?!fediverse\/?$)[^/]+\/?$/, messagesRoute],
  [/^\/bluesky\/profile\/[^/]+\/?$/, signedInScreen('blueskyProfile', 'pageTitle.blueskyProfile')],
  [/^\/(?:users\/[^/]+\/)?posts\/[^/]+\/?$/, publicScreen('localPost', 'pageTitle.post')],
  [/^\/(?:users\/[^/]+\/)?articles\/[^/]+\/?$/, publicScreen('articleDetail', 'pageTitle.article')],
  [/^\/users\/[^/]+\/?$/, publicScreen('localUser', 'pageTitle.profile')],
  [
    /^\/bluesky\/profile\/did:[a-z]+:[^/]+\/post\/[^/]+\/?$/,
    signedInScreen('blueskyPost', 'pageTitle.blueskyPost'),
  ],
];

export const routeOfPath = (pathname: string): ScreenRoute | undefined =>
  inPageRouteOfPath(pathname) ?? exactRoutes.get(pathname)
    ?? patternRoutes.find(([pattern]) => pattern.test(pathname))?.[1];
