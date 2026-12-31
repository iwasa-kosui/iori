import {
  ACTION_ATTRIBUTE,
  BOTTOM_BAR_ATTRIBUTE,
  ITEM_ATTRIBUTE,
  POST_ATTRIBUTE,
  SELECTED_ATTRIBUTE,
  TOP_BAR_ATTRIBUTE,
} from './attributes.ts';
import type { ListView } from './listNavigator.ts';

const MARGIN = 12;

const itemElements = (): ReadonlyArray<Readonly<{ id: string; element: HTMLElement }>> => {
  const counts = new Map<string, number>();
  return [...document.querySelectorAll<HTMLElement>(`[${ITEM_ATTRIBUTE}]`)]
    .filter((element) => element.closest('dialog') === null && element.getBoundingClientRect().height > 0)
    .map((element) => {
      const value = element.getAttribute(ITEM_ATTRIBUTE) ?? '';
      const count = counts.get(value) ?? 0;
      counts.set(value, count + 1);
      return { id: count === 0 ? value : `${value}#${count}`, element };
    });
};

const elementOf = (id: string): HTMLElement | undefined => itemElements().find((item) => item.id === id)?.element;

const shownRects = (attribute: string): readonly DOMRect[] =>
  [...document.querySelectorAll(`[${attribute}]`)]
    .filter((element) => element.getClientRects().length > 0)
    .map((element) => element.getBoundingClientRect());

const release = (except?: HTMLElement): void => {
  for (const element of document.querySelectorAll(`[${SELECTED_ATTRIBUTE}]`)) {
    if (element === except) continue;
    element.removeAttribute(SELECTED_ATTRIBUTE);
    element.removeAttribute('tabindex');
  }
};

export const domListView: ListView = {
  boxes: () =>
    itemElements().map(({ id, element }) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { id, postId: element.getAttribute(POST_ATTRIBUTE) ?? undefined, top, bottom };
    }),
  viewport: () => ({
    top: Math.max(MARGIN, ...shownRects(TOP_BAR_ATTRIBUTE).map((rect) => rect.bottom + MARGIN)),
    bottom: Math.min(
      window.innerHeight - MARGIN,
      ...shownRects(BOTTOM_BAR_ATTRIBUTE).map((rect) => rect.top - MARGIN),
    ),
  }),
  scrollBy: (delta) => {
    const before = window.scrollY;
    // 滑らかに動かすと、連打や長押しのときに次の判定が途中の位置を読む
    window.scrollBy({ top: delta, behavior: 'instant' });
    return window.scrollY !== before;
  },
  mark: (id, takeFocus) => {
    const element = elementOf(id);
    if (element === undefined) return;
    release(element);
    element.setAttribute(SELECTED_ATTRIBUTE, '');
    element.tabIndex = -1;
    if (takeFocus || document.activeElement === null || document.activeElement === document.body) {
      element.focus({ preventScroll: true });
    }
  },
  unmark: () => release(),
  click: (id, action) => {
    const target = elementOf(id)?.querySelector<HTMLElement>(`[${ACTION_ATTRIBUTE}="${action}"]`);
    if (target === null || target === undefined || target.matches(':disabled')) {
      if (action !== 'open') return false;
      // 行の作りを問わず開けるように、印が無ければ最初のリンクを開く
      const link = elementOf(id)?.querySelector<HTMLAnchorElement>('a[href]:not([tabindex="-1"])');
      link?.click();
      return link !== null && link !== undefined;
    }
    target.click();
    return true;
  },
};
