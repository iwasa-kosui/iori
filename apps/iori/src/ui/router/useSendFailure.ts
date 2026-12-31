import { useCallback } from 'hono/jsx';

import { showToast } from '../components/toast.ts';
import { useScreenNavigation } from './useScreenNavigation.ts';

/** 送信の失敗を伝える。送信中に画面を離れていれば、移った先で知らせる */
export const useSendFailure = (): (message: string, show: (message: string) => void) => void => {
  const { isShown } = useScreenNavigation();
  return useCallback((message, show) => {
    show(message);
    if (!isShown()) showToast(message, 'error');
  }, []);
};
