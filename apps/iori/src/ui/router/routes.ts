import { inPageRouteOfPath, publicScreen, type ScreenRoute } from './inPageRoutes.ts';

export * from './inPageRoutes.ts';

const exactRoutes: ReadonlyMap<string, ScreenRoute> = new Map([
  ['/follow', publicScreen('follow', 'pageTitle.follow')],
  ['/sign-in', publicScreen('signIn', 'pageTitle.signIn')],
  ['/sign-up', publicScreen('signUp', 'pageTitle.signUp')],
]);

export const routeOfPath = (pathname: string): ScreenRoute | undefined =>
  inPageRouteOfPath(pathname) ?? exactRoutes.get(pathname);
