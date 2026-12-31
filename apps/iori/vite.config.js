import { defineConfig } from 'vite';

import { clientBuildPlugin } from './scripts/clientBuildPlugin.ts';
import { plainDynamicImportPlugin } from './scripts/plainDynamicImportPlugin.ts';
import { stylesheetPlugin } from './scripts/stylesheetPlugin.ts';

export default defineConfig({
  plugins: [plainDynamicImportPlugin(), stylesheetPlugin(), clientBuildPlugin()],
  esbuild: {
    jsxImportSource: 'hono/jsx/dom',
  },
  build: {
    // 一覧を埋め込むと約5KB 増える。押される前の先読みで補う
    modulePreload: false,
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
        // どの画面も読む小さい部品を1つにまとめ、要求の数と大きさを減らす
        codeSplitting: {
          groups: [{
            name: 'navigation',
            test:
              /src\/ui\/(router\/(navigate|messagesAccess|leaveGuard|screenUrl|historyEntry|useScreenNavigation|viewerData|shownData)|hooks\/homeSnapshotKey|components\/focusLost)\.ts$/,
          }],
        },
      },
    },
  },
});
