export type AnchorRect = Readonly<{ top: number; bottom: number; right: number }>;
export type Size = Readonly<{ width: number; height: number }>;

const MARGIN = 12;
const GAP = 4;

/** 開いたメニューは、起点の右端にそろえて下に出す。下に入らなければ上に出し、画面の外へは出さない */
export const menuPosition = (
  anchor: AnchorRect,
  menu: Size,
  viewport: Size,
): Readonly<{ top: number; left: number }> => {
  const fitsBelow = anchor.bottom + menu.height + MARGIN <= viewport.height;
  return {
    left: Math.max(MARGIN, Math.min(viewport.width - menu.width - MARGIN, anchor.right - menu.width)),
    top: fitsBelow ? anchor.bottom + GAP : Math.max(MARGIN, anchor.top - menu.height - GAP),
  };
};

/** 開いた後のスクロールに追従する位置。起点が画面の外へ出たら undefined を返し、呼び出し側で閉じる */
export const followPosition = (
  anchor: AnchorRect,
  menu: Size,
  viewport: Size,
): Readonly<{ top: number; left: number }> | undefined =>
  anchor.bottom <= 0 || anchor.top >= viewport.height ? undefined : menuPosition(anchor, menu, viewport);
