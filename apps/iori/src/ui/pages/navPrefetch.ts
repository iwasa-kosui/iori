import { fetchVerifyCredentials } from '../api/mastodonClient.ts';
import { createPrefetcher, pathnameOfNavLink, readIsLoggedIn, readSaveData } from '../api/navPrefetch.ts';
import { readMeCache, writeMeCache } from '../api/pageCache.ts';
import { clearAllCache } from '../api/responseCache.ts';
import { applySidebarAccount } from '../api/sidebarAccount.ts';

if (globalThis.window) {
  if (!readIsLoggedIn(document)) {
    clearAllCache();
  } else {
    const cached = readMeCache();
    if (cached !== undefined) {
      applySidebarAccount(document, cached);
    } else {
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
    });
    const onIntent = (event: Event) => {
      const pathname = pathnameOfNavLink(event.target, window.location.origin);
      if (pathname !== undefined) void prefetcher.prefetch(pathname);
    };
    document.addEventListener('pointerover', onIntent, { passive: true });
    document.addEventListener('touchstart', onIntent, { passive: true });
  }
}
