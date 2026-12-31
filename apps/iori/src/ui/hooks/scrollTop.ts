import { useEffect } from 'hono/jsx';

import { AT_TOP_THRESHOLD_PX } from './readingPosition.ts';

export const isAtTop = (): boolean => window.scrollY <= AT_TOP_THRESHOLD_PX;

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
