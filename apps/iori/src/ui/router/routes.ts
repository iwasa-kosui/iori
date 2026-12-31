import type { MessageKey } from '../../i18n/messages.ts';
import { settingsPageOfPath } from '../components/settings/catalog.ts';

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

export type ScreenRoute = Readonly<{
  /** static/<screen>.js の名前でもある */
  screen: ScreenName;
  title?: Extract<MessageKey, `pageTitle.${string}`>;
  access: 'public' | 'signedIn';
  shell: 'standard' | 'wide';
}>;

const publicScreen = (screen: ScreenName, title?: ScreenRoute['title']): ScreenRoute => ({
  screen,
  ...(title === undefined ? {} : { title }),
  access: 'public',
  shell: 'standard',
});

const signedInScreen = (screen: ScreenName, title: ScreenRoute['title']): ScreenRoute => ({
  ...publicScreen(screen, title),
  access: 'signedIn',
});

const settingsRoute: ScreenRoute = { ...signedInScreen('settings', 'pageTitle.settings'), shell: 'wide' };

const messagesRoute = signedInScreen('messages', 'pageTitle.messages');

const exactRoutes: ReadonlyMap<string, ScreenRoute> = new Map([
  ['/', publicScreen('home')],
  ['/about', publicScreen('about', 'pageTitle.about')],
  ['/articles', publicScreen('articles', 'pageTitle.articles')],
  ['/bookmarks', signedInScreen('bookmarks', 'pageTitle.bookmarks')],
  ['/federated', signedInScreen('federatedTimeline', 'pageTitle.federatedTimeline')],
  ['/feeds', signedInScreen('blueskyFeeds', 'pageTitle.feeds')],
  ['/follow', publicScreen('follow', 'pageTitle.follow')],
  ['/likes', publicScreen('likedPosts', 'pageTitle.likes')],
  ['/messages', messagesRoute],
  ['/notifications', publicScreen('notifications', 'pageTitle.notifications')],
  ['/search', publicScreen('search', 'pageTitle.search')],
  ['/settings', settingsRoute],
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
  exactRoutes.get(pathname)
    ?? (settingsPageOfPath(pathname) === undefined ? undefined : settingsRoute)
    ?? patternRoutes.find(([pattern]) => pattern.test(pathname))?.[1];

export const shellClassOf = ({ shell }: ScreenRoute, isLoggedIn: boolean): string => {
  if (!isLoggedIn) return 'shell shell-solo';
  return shell === 'wide' ? 'shell shell-wide' : 'shell';
};

export const bodyClassOf = ({ shell }: ScreenRoute): string | undefined => shell === 'wide' ? 'no-fab' : undefined;
