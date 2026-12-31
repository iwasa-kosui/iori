import { useCallback } from 'hono/jsx';

import { publishPostChange } from '../router/postChanges.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';

export const useBlueskyItemsChange = (updateItems: BlueskyItemsUpdater | undefined): BlueskyItemsUpdater =>
  useCallback((update) => {
    publishPostChange({ kind: 'blueskyUpdated', update });
    updateItems?.(update);
  }, [updateItems]);
