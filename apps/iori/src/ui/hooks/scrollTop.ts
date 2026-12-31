import { useCallback, useEffect, useLayoutEffect, useRef } from 'hono/jsx';

import { AT_TOP_THRESHOLD_PX } from './readingPosition.ts';

const isAtTop = (): boolean => window.scrollY <= AT_TOP_THRESHOLD_PX;

/** 画面を離れた後は、離れた時点の位置で答える。その後のスクロール位置は、移った先の画面のもの */
export const useIsAtTop = (): () => boolean => {
  const leftAtTop = useRef<boolean | undefined>(undefined);
  useLayoutEffect(() => {
    leftAtTop.current = undefined;
    return () => {
      leftAtTop.current = isAtTop();
    };
  }, []);
  return useCallback(() => leftAtTop.current ?? isAtTop(), []);
};

export const scrollToTop = (): void => window.scrollTo({ top: 0, behavior: 'smooth' });

export const useShowAtTop = (isWaiting: boolean, show: () => void): void => {
  useEffect(() => {
    if (!isWaiting) return;
    const handleScroll = () => {
      if (isAtTop()) show();
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isWaiting, show]);
};
