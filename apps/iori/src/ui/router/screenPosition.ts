import { anchorFromRects, AT_TOP_THRESHOLD_PX, scrollCorrection } from '../hooks/readingPosition.ts';
import { ITEM_ATTRIBUTE } from '../keyboard/attributes.ts';

const MAX_POSITIONS = 50;

/** 画面を離れる前に押したリンク。戻ったときにフォーカスを戻す */
export type LinkOrigin = Readonly<{ href: string; itemId: string | undefined }>;

export type ScreenPosition = Readonly<{
  y: number;
  /** 画面の上端に見えている行と、その上端の画面内の位置 */
  anchor: Readonly<{ key: string; offset: number }> | undefined;
  origin?: LinkOrigin | undefined;
}>;

/** 古い順に並べた、履歴の目印ごとの位置 */
export type ScreenPositions = ReadonlyMap<string, ScreenPosition>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const parsePosition = (value: unknown): ScreenPosition | undefined => {
  if (!isRecord(value) || typeof value.y !== 'number') return undefined;
  const { y, anchor, origin } = value;
  return {
    y,
    anchor: isRecord(anchor) && typeof anchor.key === 'string' && typeof anchor.offset === 'number'
      ? { key: anchor.key, offset: anchor.offset }
      : undefined,
    origin: isRecord(origin) && typeof origin.href === 'string'
      ? { href: origin.href, itemId: typeof origin.itemId === 'string' ? origin.itemId : undefined }
      : undefined,
  };
};

export const ScreenPositions = {
  empty: new Map() as ScreenPositions,
  save: (positions: ScreenPositions, entryKey: string, position: ScreenPosition): ScreenPositions =>
    new Map(
      [...[...positions].filter(([key]) => key !== entryKey), [entryKey, position] as const].slice(-MAX_POSITIONS),
    ),
  serialize: (positions: ScreenPositions): string => JSON.stringify([...positions]),
  parse: (raw: string | null): ScreenPositions => {
    try {
      const value: unknown = JSON.parse(raw ?? '[]');
      if (!Array.isArray(value)) return ScreenPositions.empty;
      return new Map(value.flatMap((entry: unknown) => {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string') return [];
        const position = parsePosition(entry[1]);
        return position === undefined ? [] : [[entry[0], position] as const];
      }));
    } catch {
      return ScreenPositions.empty;
    }
  },
} as const;

const rowsOfScreen = (): readonly HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(`main [${ITEM_ATTRIBUTE}]`)].filter((row) =>
    row.closest('dialog') === null
  );

export const capturePosition = (): ScreenPosition => {
  const y = window.scrollY;
  if (y <= AT_TOP_THRESHOLD_PX) return { y, anchor: undefined };
  const rects = rowsOfScreen().map((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return { key: row.getAttribute(ITEM_ATTRIBUTE) ?? '', top, bottom };
  });
  return { y, anchor: anchorFromRects(rects, y) };
};

/** 位置を合わせる。目印の行が見つかれば true を返す */
const applyPosition = ({ y, anchor }: ScreenPosition): boolean => {
  const row = anchor === undefined
    ? undefined
    : rowsOfScreen().find((element) => element.getAttribute(ITEM_ATTRIBUTE) === anchor.key);
  if (anchor === undefined || row === undefined) {
    if (Math.abs(window.scrollY - y) >= 1) window.scrollTo({ top: y, behavior: 'instant' });
    return Math.abs(window.scrollY - y) < 1;
  }
  const delta = scrollCorrection(anchor, row.getBoundingClientRect().top);
  if (delta !== 0) window.scrollBy({ top: delta, behavior: 'instant' });
  return true;
};

const applyHash = (hash: string): boolean => {
  const element = document.getElementById(decodeURIComponent(hash.slice(1)));
  if (element === null || element instanceof HTMLDialogElement) return false;
  element.scrollIntoView({ behavior: 'instant', block: 'start' });
  return true;
};

/** 画像の高さなどが決まるまで、位置を合わせ直す時間 */
const SETTLE_MS = 1000;
/** 目印の行が届くのを待つ時間 */
const WAIT_MS = 5000;

const USER_INPUTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

let stopApplying: () => void = () => {};

/** 画面が自分でスクロールするときに、前の位置へ戻す動きを止める */
export const releasePosition = (): void => stopApplying();

/** 利用者が操作するか、位置が落ち着くまで、apply を繰り返す。戻り値を呼ぶと止める */
const keepApplying = (apply: () => boolean): () => void => {
  let deadline = setTimeout(() => stop(), WAIT_MS);
  let isFound = false;
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => run());
  const stop = () => {
    clearTimeout(deadline);
    cancelAnimationFrame(frame);
    observer?.disconnect();
    for (const type of USER_INPUTS) window.removeEventListener(type, stop);
  };
  const run = () => {
    if (!apply() || isFound) return;
    isFound = true;
    clearTimeout(deadline);
    deadline = setTimeout(stop, SETTLE_MS);
  };
  for (const type of USER_INPUTS) window.addEventListener(type, stop, { passive: true });
  const frame = requestAnimationFrame(run);
  observer?.observe(document.body);
  stopApplying = stop;
  return stop;
};

export const keepPosition = (position: ScreenPosition): () => void => {
  applyPosition(position);
  return keepApplying(() => applyPosition(position));
};

export const keepHashPosition = (hash: string): () => void => {
  applyHash(hash);
  return keepApplying(() => applyHash(hash));
};

const itemIdOf = (element: Element): string | undefined =>
  element.closest(`[${ITEM_ATTRIBUTE}]`)?.getAttribute(ITEM_ATTRIBUTE) ?? undefined;

export const originOf = (link: HTMLAnchorElement): LinkOrigin => ({
  href: link.getAttribute('href') ?? '',
  itemId: itemIdOf(link),
});

export const findOrigin = ({ href, itemId }: LinkOrigin): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(`a[href="${CSS.escape(href)}"]`)].find((link) =>
    itemIdOf(link) === itemId && link.getClientRects().length > 0
  );
