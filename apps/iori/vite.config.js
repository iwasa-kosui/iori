import { defineConfig } from 'vite';

import { stylesheetPlugin } from './scripts/stylesheetPlugin.ts';

export default defineConfig({
  plugins: [stylesheetPlugin()],
  esbuild: {
    jsxImportSource: 'hono/jsx/dom',
  },
  build: {
    rollupOptions: {
      input: {
        home: './src/ui/entries/home.tsx',
        remoteUser: './src/ui/entries/remoteUser.tsx',
        localUser: './src/ui/entries/localUser.tsx',
        localPost: './src/ui/entries/localPost.tsx',
        blueskyPost: './src/ui/entries/blueskyPost.tsx',
        articles: './src/ui/entries/articles.tsx',
        articleDetail: './src/ui/entries/articleDetail.tsx',
        signIn: './src/ui/entries/signIn.tsx',
        signUp: './src/ui/entries/signUp.tsx',
        follow: './src/ui/entries/follow.tsx',
        about: './src/ui/entries/about.tsx',
        notifications: './src/ui/entries/notifications.tsx',
        likedPosts: './src/ui/entries/likedPosts.tsx',
        bookmarks: './src/ui/entries/bookmarks.tsx',
        federatedTimeline: './src/ui/entries/federatedTimeline.tsx',
        search: './src/ui/entries/search.tsx',
        settings: './src/ui/entries/settings.tsx',
        blueskyProfile: './src/ui/entries/blueskyProfile.tsx',
        messages: './src/ui/entries/messages.tsx',
        blueskyFeeds: './src/ui/entries/blueskyFeeds.tsx',
        navPrefetch: './src/ui/pages/navPrefetch.ts',
        notificationBadge: './src/ui/pages/notificationBadge.ts',
        glassBend: './src/ui/pages/glassBend.ts',
        shortcuts: './src/ui/pages/shortcuts.tsx',
      },
      output: {
        entryFileNames: 'static/[name].js',
        chunkFileNames: 'static/chunks/[name]-[hash].js',
        assetFileNames: 'static/chunks/[name]-[hash][extname]',
      },
    },
  },
});
