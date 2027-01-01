import type { ScreenNameKey } from '../../i18n/screenNames.ts';
import { SETTINGS_PAGES, settingsPageOfPath } from '../components/settings/settingsPages.ts';

export type ScreenName =
  | 'about'
  | 'articleDetail'
  | 'articles'
  | 'blueskyFeeds'
  | 'blueskyPost'
  | 'blueskyProfile'
  | 'bookmarks'
  | 'federatedTimeline'
  | 'follow'
  | 'home'
  | 'likedPosts'
  | 'localPost'
  | 'localUser'
  | 'messages'
  | 'notifications'
  | 'remoteUser'
  | 'search'
  | 'settings'
  | 'signIn'
  | 'signUp';

type NameOfKey = (key: ScreenNameKey) => string;

/** HTML を取り直さずに、互いに移れる画面 */
export const IN_PAGE_SCREENS = [
  'home',
  'notifications',
  'search',
  'settings',
  'likedPosts',
  'bookmarks',
  'articles',
  'blueskyFeeds',
  'federatedTimeline',
  'localPost',
  'localUser',
  'remoteUser',
  'articleDetail',
  'about',
  'blueskyPost',
  'blueskyProfile',
  'messages',
] as const satisfies readonly ScreenName[];

export type InPageScreen = (typeof IN_PAGE_SCREENS)[number];

export const isInPageScreen = (screen: ScreenName): screen is InPageScreen =>
  (IN_PAGE_SCREENS as readonly ScreenName[]).includes(screen);

export type ScreenRoute = Readonly<{
  /** static/<screen>.js の名前でもある */
  screen: ScreenName;
  title?: Extract<ScreenNameKey, `pageTitle.${string}`>;
  access: 'public' | 'signedIn';
  shell: 'standard' | 'wide';
}>;

export const publicScreen = (screen: ScreenName, title?: ScreenRoute['title']): ScreenRoute => ({
  screen,
  ...(title === undefined ? {} : { title }),
  access: 'public',
  shell: 'standard',
});

export const signedInScreen = (screen: ScreenName, title: ScreenRoute['title']): ScreenRoute => ({
  ...publicScreen(screen, title),
  access: 'signedIn',
});

const settingsRoute: ScreenRoute = { ...signedInScreen('settings', 'pageTitle.settings'), shell: 'wide' };

const messagesRoute = signedInScreen('messages', 'pageTitle.messages');

const routes: ReadonlyMap<string, ScreenRoute> = new Map([
  ['/', publicScreen('home')],
  ['/about', publicScreen('about', 'pageTitle.about')],
  ['/articles', publicScreen('articles', 'pageTitle.articles')],
  ['/bookmarks', signedInScreen('bookmarks', 'pageTitle.bookmarks')],
  ['/federated', signedInScreen('federatedTimeline', 'pageTitle.federatedTimeline')],
  ['/feeds', signedInScreen('blueskyFeeds', 'pageTitle.feeds')],
  ['/likes', publicScreen('likedPosts', 'pageTitle.likes')],
  ['/messages', messagesRoute],
  ['/notifications', publicScreen('notifications', 'pageTitle.notifications')],
  ['/search', publicScreen('search', 'pageTitle.search')],
  ['/settings', settingsRoute],
]);

const patternRoutes: readonly (readonly [RegExp, ScreenRoute])[] = [
  [/^\/remote-users\/[^/]+\/?$/, publicScreen('remoteUser', 'pageTitle.profile')],
  [/^\/bluesky\/profile\/[^/]+\/?$/, signedInScreen('blueskyProfile', 'pageTitle.blueskyProfile')],
  [/^\/(?:users\/[^/]+\/)?posts\/[^/]+\/?$/, publicScreen('localPost', 'pageTitle.post')],
  [/^\/(?:users\/[^/]+\/)?articles\/[^/]+\/?$/, publicScreen('articleDetail', 'pageTitle.article')],
  [/^\/users\/[^/]+\/?$/, publicScreen('localUser', 'pageTitle.profile')],
  [
    /^\/bluesky\/profile\/did:[a-z]+:[^/]+\/post\/[^/]+\/?$/,
    signedInScreen('blueskyPost', 'pageTitle.blueskyPost'),
  ],
  [/^\/messages\/fediverse\/[^/]+\/?$/, messagesRoute],
  [/^\/messages\/(?!fediverse\/?$)[^/]+\/?$/, messagesRoute],
];

export const inPageRouteOfPath = (pathname: string): ScreenRoute | undefined =>
  routes.get(pathname)
    ?? (settingsPageOfPath(pathname) === undefined ? undefined : settingsRoute)
    ?? patternRoutes.find(([pattern]) => pattern.test(pathname))?.[1];

export const shellClassOf = ({ shell }: ScreenRoute, isLoggedIn: boolean): string => {
  if (!isLoggedIn) return 'shell shell-solo';
  return shell === 'wide' ? 'shell shell-wide' : 'shell';
};

export const titleOf = ({ title }: ScreenRoute, t: NameOfKey, siteName: string): string =>
  title === undefined ? siteName : `${t(title)} | ${siteName}`;

/** 画面を移ったときに読み上げる名前 */
export const screenNameOf = (
  { route, pathname }: Readonly<{ route: ScreenRoute; pathname: string }>,
  t: NameOfKey,
): string => {
  const settingsPage = settingsPageOfPath(pathname);
  return settingsPage === undefined ? t(route.title ?? 'nav.home') : SETTINGS_PAGES[settingsPage].title;
};
