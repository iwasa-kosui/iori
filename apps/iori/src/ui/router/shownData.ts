import { clearAllCache } from '../api/responseCache.ts';
import { screenStore } from './screenStore.ts';

export const clearShownData = (): void => {
  screenStore.clear();
  clearAllCache();
};

export const leaveForSignIn = (): void => {
  clearShownData();
  window.location.href = '/sign-in';
};
