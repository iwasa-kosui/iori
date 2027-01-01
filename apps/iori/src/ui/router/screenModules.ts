import type { FC } from 'hono/jsx';

import type { InPageScreen } from './inPageRoutes.ts';
import type { ScreenProps } from './screen.ts';

export type Screen = FC<ScreenProps>;
export type ScreenLoaders = Readonly<Record<InPageScreen, () => Promise<Screen>>>;

export const screenLoaders: ScreenLoaders = {
  home: async () => (await import('../pages/home.tsx')).HomeScreen,
  notifications: async () => (await import('../pages/notifications.tsx')).NotificationsScreen,
  search: async () => (await import('../pages/search.tsx')).SearchScreen,
  settings: async () => (await import('../pages/settings.tsx')).SettingsScreen,
  likedPosts: async () => (await import('../pages/likedPosts.tsx')).LikedPostsScreen,
  bookmarks: async () => (await import('../pages/bookmarks.tsx')).BookmarksScreen,
  articles: async () => (await import('../pages/articles.tsx')).ArticlesScreen,
  blueskyFeeds: async () => (await import('../pages/blueskyFeeds.tsx')).BlueskyFeedsScreen,
  federatedTimeline: async () => (await import('../pages/federatedTimeline.tsx')).FederatedTimelineScreen,
  localPost: async () => (await import('../pages/localPost.tsx')).LocalPostScreen,
  localUser: async () => (await import('../pages/localUser.tsx')).LocalUserScreen,
  remoteUser: async () => (await import('../pages/remoteUser.tsx')).RemoteUserScreen,
  articleDetail: async () => (await import('../pages/articleDetail.tsx')).ArticleDetailScreen,
  about: async () => (await import('../pages/about.tsx')).AboutScreen,
  blueskyPost: async () => (await import('../pages/blueskyPost.tsx')).BlueskyPostScreen,
  blueskyProfile: async () => (await import('../pages/blueskyProfile.tsx')).BlueskyProfileScreen,
  messages: async () => (await import('../pages/messages.tsx')).MessagesScreen,
};

export type ScreenModules = Readonly<{
  loaded: (screen: InPageScreen) => Screen | undefined;
  load: (screen: InPageScreen) => Promise<Screen>;
}>;

export const createScreenModules = (
  loaders: ScreenLoaders,
  first: Readonly<{ screen: InPageScreen; Screen: Screen }>,
): ScreenModules => {
  const loaded = new Map<InPageScreen, Screen>([[first.screen, first.Screen]]);
  const loading = new Map<InPageScreen, Promise<Screen>>();
  return {
    loaded: (screen) => loaded.get(screen),
    load: (screen) => {
      const current = loading.get(screen);
      if (current !== undefined) return current;
      const promise = loaders[screen]().then((Screen) => {
        loaded.set(screen, Screen);
        return Screen;
      }).finally(() => loading.delete(screen));
      loading.set(screen, promise);
      return promise;
    },
  };
};
