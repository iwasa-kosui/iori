import { useContext, useEffect } from 'hono/jsx';

import { ScreenPath } from './useScreenState.ts';

/** 同じ画面の中で履歴を移ったときに呼ぶ。次の画面を待つ間は、前の画面を出したまま URL が変わる */
export const useScreenPop = (onPop: () => void): void => {
  const screenPath = useContext(ScreenPath);

  useEffect(() => {
    const handlePopState = () => {
      if (screenPath === undefined || window.location.pathname === screenPath) onPop();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [screenPath]);
};
