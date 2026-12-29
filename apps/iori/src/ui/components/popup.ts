import { followPosition, menuPosition } from './menuPosition.ts';

// popover に対応していないブラウザーは、showPopover を持たず、:popover-open の照合で例外を投げる
const supportsPopover = (element: HTMLElement): boolean => typeof element.showPopover === 'function';

export const showOnTop = (element: HTMLElement): void => {
  if (supportsPopover(element) && !element.matches(':popover-open')) element.showPopover();
};

export const hideFromTop = (element: HTMLElement): void => {
  if (supportsPopover(element) && element.matches(':popover-open')) element.hidePopover();
};

const layoutOf = (popup: HTMLElement, anchor: HTMLElement) =>
  [
    anchor.getBoundingClientRect(),
    { width: popup.offsetWidth, height: popup.offsetHeight },
    { width: window.innerWidth, height: window.innerHeight },
  ] as const;

const moveTo = (popup: HTMLElement, { top, left }: Readonly<{ top: number; left: number }>): void => {
  popup.style.top = `${top}px`;
  popup.style.left = `${left}px`;
};

export const placeByAnchor = (popup: HTMLElement, anchor: HTMLElement): void =>
  moveTo(popup, menuPosition(...layoutOf(popup, anchor)));

/** 起点に合わせて置き直す。起点が画面の外へ出ていたら false を返す */
export const followAnchor = (popup: HTMLElement, anchor: HTMLElement): boolean => {
  const position = followPosition(...layoutOf(popup, anchor));
  if (position !== undefined) moveTo(popup, position);
  return position !== undefined;
};
