import { inPageRouteOfPath, publicScreen, type ScreenRoute, signedInScreen } from './inPageRoutes.ts';

export * from './inPageRoutes.ts';

const messagesRoute = signedInScreen('messages', 'pageTitle.messages');

const exactRoutes: ReadonlyMap<string, ScreenRoute> = new Map([
  ['/follow', publicScreen('follow', 'pageTitle.follow')],
  ['/messages', messagesRoute],
  ['/sign-in', publicScreen('signIn', 'pageTitle.signIn')],
  ['/sign-up', publicScreen('signUp', 'pageTitle.signUp')],
]);

const patternRoutes: readonly (readonly [RegExp, ScreenRoute])[] = [
  [/^\/messages\/fediverse\/[^/]+\/?$/, messagesRoute],
  [/^\/messages\/(?!fediverse\/?$)[^/]+\/?$/, messagesRoute],
];

export const routeOfPath = (pathname: string): ScreenRoute | undefined =>
  inPageRouteOfPath(pathname) ?? exactRoutes.get(pathname)
    ?? patternRoutes.find(([pattern]) => pattern.test(pathname))?.[1];
