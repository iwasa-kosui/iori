import { isCurrentNav } from '../components/navCurrent.ts';
import { bodyClassOf, type ScreenRoute, shellClassOf } from './inPageRoutes.ts';

const NAV_LINKS = '.side nav a, .tab-bar a';

export const markCurrentNav = (pathname: string): void => {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(NAV_LINKS)) {
    if (isCurrentNav(link.pathname, pathname)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
};

export const applyFrame = (route: ScreenRoute, isLoggedIn: boolean): void => {
  const shell = document.querySelector('.shell');
  if (shell !== null) shell.className = shellClassOf(route, isLoggedIn);
  document.body.className = bodyClassOf(route) ?? '';
};
