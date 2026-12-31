import { clearAllCache } from '../api/responseCache.ts';
import { screenStore } from './screenStore.ts';

const listeners = new Set<() => void>();

export const onShownDataCleared = (listener: () => void): () => void => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const clearShownData = (): void => {
  screenStore.clear();
  clearAllCache();
  for (const listener of listeners) listener();
};

export const leaveForSignIn = (): void => {
  clearShownData();
  window.location.href = '/sign-in';
};
