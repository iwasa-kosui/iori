import { isCurrentNav } from '../components/navCurrent.ts';
import { type ScreenRoute, shellClassOf } from './inPageRoutes.ts';

const NAV_LINKS = '.side nav a, .tab-bar a';
const ACCOUNT_LINK = '[data-sidebar-account]';

const mark = (link: Element, isCurrent: boolean): void => {
  if (isCurrent) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
};

export const markCurrentNav = (pathname: string): void => {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(NAV_LINKS)) {
    mark(link, isCurrentNav(link.pathname, pathname));
  }
  const account = document.querySelector<HTMLAnchorElement>(ACCOUNT_LINK);
  if (account !== null) mark(account, account.pathname === pathname);
};

export const applyFrame = (route: ScreenRoute, isLoggedIn: boolean): void => {
  const shell = document.querySelector('.shell');
  if (shell !== null) shell.className = shellClassOf(route, isLoggedIn);
};
