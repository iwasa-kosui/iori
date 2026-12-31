import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { type BlueskyStatus, fetchBlueskyStatus } from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { savedKind } from '../router/screenStore.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { isStaleGeneration, startGeneration } from './generation.ts';

export type UseBlueskyStatusReturn = Readonly<{
  status: BlueskyStatus | undefined;
  loadFailed: boolean;
  reload: () => Promise<void>;
}>;

const statusKind = savedKind<BlueskyStatus | undefined>({ scope: 'path' });

export const useBlueskyStatus = (saveAs?: string): UseBlueskyStatusReturn => {
  const [status, setStatus] = useScreenState<BlueskyStatus | undefined>(saveAs, () => undefined, statusKind);
  const [loadFailed, setLoadFailed] = useState(false);
  const generationRef = useRef(0);

  const reload = useCallback(async () => {
    const generation = startGeneration(generationRef);
    try {
      const next = await fetchBlueskyStatus();
      if (isStaleGeneration(generationRef, generation)) return;
      setStatus(next);
      setLoadFailed(false);
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      console.error('Failed to load the Bluesky status:', error);
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (readIsLoggedIn(document)) reload();
    else setLoadFailed(true);
  }, [reload]);

  return { status, loadFailed, reload } as const;
};
