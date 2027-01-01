import { useEffect, useState } from 'hono/jsx';

import { fetchPreferences } from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { DEFAULT_POST_VISIBILITY, type PostVisibility } from '../components/postVisibility.ts';

export const createDefaultPostVisibilityCache = (fetchDefault: () => Promise<PostVisibility>) => {
  let cached: Promise<PostVisibility> | undefined;
  let loaded: PostVisibility | undefined;

  return {
    load: (): Promise<PostVisibility> => {
      if (cached !== undefined) return cached;
      const promise = fetchDefault();
      cached = promise;
      promise.then(
        (visibility) => {
          if (cached === promise) loaded = visibility;
        },
        () => {
          if (cached === promise) cached = undefined;
        },
      );
      return promise;
    },
    peek: (): PostVisibility | undefined => loaded,
    replace: (visibility: PostVisibility): void => {
      cached = Promise.resolve(visibility);
      loaded = visibility;
    },
    clear: (): void => {
      cached = undefined;
      loaded = undefined;
    },
  };
};

const cache = createDefaultPostVisibilityCache(async () => (await fetchPreferences()).defaultPostVisibility);

export const replaceDefaultPostVisibility = cache.replace;

export const useDefaultPostVisibility = (): Readonly<{ defaultVisibility: PostVisibility; isLoading: boolean }> => {
  const [visibility, setVisibility] = useState<PostVisibility>(() => cache.peek() ?? DEFAULT_POST_VISIBILITY);
  const [isLoading, setIsLoading] = useState(() => cache.peek() === undefined);

  useEffect(() => {
    if (!readIsLoggedIn(document)) return;
    cache.load().then(
      (loaded) => {
        setVisibility(loaded);
        setIsLoading(false);
      },
      () => setIsLoading(false),
    );
  }, []);

  return { defaultVisibility: visibility, isLoading };
};
