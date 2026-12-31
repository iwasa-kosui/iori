import { useLayoutEffect, useRef } from 'hono/jsx';

import { useScreenState } from '../router/useScreenState.ts';

/** 上に返信元が足されたとき、画面の下端までの余りが足りずに動かせない分の高さ */
export const missingRoom = (
  { inserted, scrollY, viewportHeight, documentHeight }: Readonly<
    Record<'inserted' | 'scrollY' | 'viewportHeight' | 'documentHeight', number>
  >,
): number => Math.max(0, scrollY + inserted + viewportHeight - documentHeight);

/** 開いた投稿の上に返信元が後から届いても、開いた投稿を画面の同じ位置に保つ */
export const useFocusedPost = (ancestorCount: number | undefined) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const ancestorsRef = useRef<HTMLDivElement>(null);
  const [minHeight, setMinHeight] = useScreenState('post:minHeight', () => 0);
  const shownCount = useRef(ancestorCount);

  useLayoutEffect(() => {
    const before = shownCount.current;
    shownCount.current = ancestorCount;
    const container = containerRef.current;
    const ancestors = ancestorsRef.current;
    const focused = ancestors?.nextElementSibling;
    if (before !== 0 || !ancestorCount || container === null || ancestors === null || !focused) return;
    // 行の下の余白も含める
    const inserted = focused.getBoundingClientRect().top - ancestors.getBoundingClientRect().top;
    const missing = missingRoom({
      inserted,
      scrollY: window.scrollY,
      viewportHeight: window.innerHeight,
      documentHeight: document.documentElement.scrollHeight,
    });
    if (missing > 0) {
      const next = Math.ceil(container.getBoundingClientRect().height + missing);
      container.style.minHeight = `${next}px`;
      setMinHeight(next);
    }
    window.scrollBy({ top: inserted, behavior: 'instant' });
  }, [ancestorCount]);

  return { containerRef, ancestorsRef, style: minHeight === 0 ? {} : { minHeight: `${minHeight}px` } } as const;
};
