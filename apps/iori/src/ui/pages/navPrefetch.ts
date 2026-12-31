import { fetchVerifyCredentials } from '../api/mastodonClient.ts';
import { createPrefetcher, pathnameOfNavLink, readIsLoggedIn, readSaveData } from '../api/navPrefetch.ts';
import { readMeCache, writeMeCache } from '../api/pageCache.ts';
import { syncThisDevice } from '../api/pushResubscribe.ts';
import { clearAllCache } from '../api/responseCache.ts';
import { applySidebarAccount } from '../api/sidebarAccount.ts';
import { screenStore } from '../router/screenStore.ts';
import { watchViewer } from '../router/viewerWatch.ts';

if (globalThis.window) {
  watchViewer();
  if (!readIsLoggedIn(document)) {
    clearAllCache();
  } else {
    const cached = readMeCache();
    if (cached !== undefined) {
      applySidebarAccount(document, cached);
    } else {
      // 利用者の情報はログインし直すまで保存されるので、購読の確認はログイン後の最初の表示だけで行う
      syncThisDevice().catch(() => undefined);
      fetchVerifyCredentials().then((me) => {
        writeMeCache(me);
        applySidebarAccount(document, me);
      }, () => undefined);
    }
    const prefetcher = createPrefetcher({
      fetch: (input, init) => fetch(input, init),
      now: () => Date.now(),
      get saveData() {
        return readSaveData(navigator);
      },
      isLoggedIn: true,
      hasSavedScreen: screenStore.has,
    });
    const onIntent = (event: Event) => {
      const pathname = pathnameOfNavLink(event.target, window.location.origin);
      if (pathname !== undefined) void prefetcher.prefetch(pathname);
    };
    document.addEventListener('pointerover', onIntent, { passive: true });
    document.addEventListener('touchstart', onIntent, { passive: true });
  }
}
