import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'hono/jsx';

import { NAV_LINK_SELECTOR } from '../api/speculationRules.ts';
import { handleSameScreenPress } from '../router/navigate.ts';
import { type HomeItem, homeItemKey } from './homeFeed.ts';
import { isHomeNavClickOnHome } from './homeNavClick.ts';
import { type ReadingAnchor, writeHomeSnapshot } from './homeSnapshot.ts';
import {
  anchorFromRects,
  AT_TOP_THRESHOLD_PX,
  type ItemRect,
  prependedKeys,
  scrollCorrection,
} from './readingPosition.ts';
import type { TimelineData } from './useTimeline.ts';

export const ITEM_KEY_ATTRIBUTE = 'data-item-key';

const SAVE_DEBOUNCE_MS = 600;
const EMPTY: ReadonlySet<string> = new Set();

export type UseReadingPositionReturn = Readonly<{
  /** 読んでいる位置より上に届いた、まだ見ていない新着のキー。 */
  unseenKeys: ReadonlySet<string>;
  /** 先頭で読んでいるときに届いた新着のキー。登場アニメーションをかける。 */
  enteringKeys: ReadonlySet<string>;
  scrollToTop: () => void;
  keepPosition: () => void;
  readAnchor: () => ReadingAnchor | undefined;
  saved: SavedReading;
}>;

/** 画面を離れるときに残す読み位置。heights は、描画する前の投稿の場所を空けておくのに使う */
export type SavedReading = Readonly<{
  anchor: ReadingAnchor | undefined;
  heights: ReadonlyMap<string, number>;
}>;

type UseReadingPositionProps = Readonly<{
  items: readonly HomeItem[];
  data: TimelineData | null;
  saved: SavedReading;
  onLeave?: (reading: SavedReading) => void;
}>;

const elementOf = (key: string): Element | null => {
  try {
    return document.querySelector(`[${ITEM_KEY_ATTRIBUTE}="${CSS.escape(key)}"]`);
  } catch {
    return null;
  }
};

const captureAnchor = (): ReadingAnchor | undefined => {
  if (window.scrollY <= AT_TOP_THRESHOLD_PX) return undefined;
  const rects: ItemRect[] = [];
  for (const element of Array.from(document.querySelectorAll(`[${ITEM_KEY_ATTRIBUTE}]`))) {
    const key = element.getAttribute(ITEM_KEY_ATTRIBUTE);
    if (key === null) continue;
    const { top, bottom } = element.getBoundingClientRect();
    rects.push({ key, top, bottom });
    if (bottom > 0) break;
  }
  return anchorFromRects(rects, window.scrollY);
};

/** 余白の折りたたみを含めるため、要素の高さではなく、次の投稿の上端との差を測る */
const measureHeights = (known: ReadonlyMap<string, number>): ReadonlyMap<string, number> => {
  const rows = [...document.querySelectorAll(`[${ITEM_KEY_ATTRIBUTE}]`)].map((row) => ({
    key: row.getAttribute(ITEM_KEY_ATTRIBUTE) ?? '',
    top: row.getBoundingClientRect().top,
  }));
  return new Map([
    ...known,
    ...rows.slice(0, -1).map(({ key, top }, index) => [key, rows[index + 1]!.top - top] as const),
  ]);
};

/**
 * ホームタイムラインの「どこまで読んだか」を扱う。
 * - スクロール中は画面上端のアイテムを読み位置として覚え、localStorage に保存する
 * - 新着が先頭に差し込まれたり画像の読み込みで高さが変わっても、読み位置が動かないようにスクロールを補正する
 * - 次に開いたときは保存した読み位置まで戻す
 */
export const useReadingPosition = (
  { items, data, saved, onLeave }: UseReadingPositionProps,
): UseReadingPositionReturn => {
  const anchorRef = useRef<ReadingAnchor | undefined>(saved.anchor);
  // 復元中はユーザーが操作するまで読み位置を上書きしない（描画途中の高さで別のアイテムを拾わないように）
  const isRestoringRef = useRef(saved.anchor !== undefined);
  const hasUnsavedRef = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const previousKeysRef = useRef<readonly string[]>([]);
  const [unseenKeys, setUnseenKeys] = useState<ReadonlySet<string>>(EMPTY);
  const [enteringKeys, setEnteringKeys] = useState<ReadonlySet<string>>(EMPTY);

  const save = useCallback(() => {
    hasUnsavedRef.current = false;
    const current = dataRef.current;
    if (current === null || current === undefined) return;
    writeHomeSnapshot({
      me: current.me,
      paging: { statuses: current.statuses, nextMaxId: current.nextMaxId, bluesky: current.bluesky },
      anchor: anchorRef.current ?? undefined,
    });
  }, []);

  const applyAnchor = useCallback(() => {
    const anchor = anchorRef.current;
    if (anchor === undefined || anchor === null) return;
    const element = elementOf(anchor.key);
    if (element === null) return;
    const delta = scrollCorrection(anchor, element.getBoundingClientRect().top);
    if (delta !== 0) window.scrollBy(0, delta);
  }, []);

  const readAnchor = useCallback(
    () => isRestoringRef.current === true ? anchorRef.current ?? undefined : captureAnchor(),
    [],
  );

  useLayoutEffect(() => {
    const keys = items.map(homeItemKey);
    const prepended = prependedKeys(previousKeysRef.current ?? [], keys);
    previousKeysRef.current = keys;
    applyAnchor();
    const frame = requestAnimationFrame(applyAnchor);
    if (prepended.length > 0) {
      if (anchorRef.current === undefined || anchorRef.current === null) {
        setEnteringKeys(new Set(prepended));
      } else {
        setUnseenKeys((prev) => new Set([...prev, ...prepended]));
      }
    }
    return () => cancelAnimationFrame(frame);
  }, [items, applyAnchor]);

  useEffect(() => {
    const root = document.documentElement;
    const previousOverflowAnchor = root.style.overflowAnchor;
    // ブラウザ標準のスクロールアンカーと二重に補正しないよう、こちらで一元的に扱う
    root.style.overflowAnchor = 'none';
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';

    let frame: number | undefined;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = () => {
      hasUnsavedRef.current = true;
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      saveTimer = setTimeout(save, SAVE_DEBOUNCE_MS);
    };

    const rememberPosition = () => {
      if (isRestoringRef.current === true) return;
      anchorRef.current = captureAnchor();
      scheduleSave();
    };

    const handleScroll = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (window.scrollY <= AT_TOP_THRESHOLD_PX) {
          setUnseenKeys((prev) => prev.size === 0 ? prev : EMPTY);
        }
        rememberPosition();
      });
    };
    const handleUserInput = () => {
      isRestoringRef.current = false;
    };
    const handleHidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(() => applyAnchor());
    resizeObserver?.observe(document.body);

    window.addEventListener('scroll', handleScroll, { passive: true });
    for (const type of ['touchstart', 'wheel', 'keydown', 'mousedown'] as const) {
      window.addEventListener(type, handleUserInput, { passive: true });
    }
    document.addEventListener('visibilitychange', handleHidden);
    window.addEventListener('pagehide', save);

    return () => {
      root.style.overflowAnchor = previousOverflowAnchor;
      history.scrollRestoration = previousRestoration;
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
        rememberPosition();
      }
      if (hasUnsavedRef.current === true) save();
      onLeave?.({ anchor: anchorRef.current ?? undefined, heights: measureHeights(saved.heights) });
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', handleScroll);
      for (const type of ['touchstart', 'wheel', 'keydown', 'mousedown'] as const) {
        window.removeEventListener(type, handleUserInput);
      }
      document.removeEventListener('visibilitychange', handleHidden);
      window.removeEventListener('pagehide', save);
    };
  }, [save, applyAnchor]);

  // タイムラインの中身が変わったら（新着・続きの読み込み・いいね等）保存し直す
  useEffect(() => {
    if (data === null) return;
    hasUnsavedRef.current = true;
    const timer = setTimeout(save, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [data, save]);

  const scrollToTop = useCallback(() => {
    isRestoringRef.current = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => handleSameScreenPress(scrollToTop), [scrollToTop]);

  // ホームを開いたままナビのホームボタンを押したら、読み直さずに最新の投稿までスクロールする
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const anchor = event.target.closest(NAV_LINK_SELECTOR);
      const isHomeNavClick = isHomeNavClickOnHome({
        href: anchor instanceof HTMLAnchorElement ? anchor.href : undefined,
        currentHref: window.location.href,
        button: event.button,
        hasModifier: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      });
      if (!isHomeNavClick) return;
      event.preventDefault();
      scrollToTop();
    };
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [scrollToTop]);

  return {
    unseenKeys,
    enteringKeys,
    scrollToTop,
    keepPosition: applyAnchor,
    readAnchor,
    saved,
  } as const;
};
