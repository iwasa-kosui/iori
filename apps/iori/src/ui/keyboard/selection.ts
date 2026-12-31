export type Selection =
  | Readonly<{ kind: 'none' }>
  // order は、選択中の項目が消えたときの移し先を決めるために持つ
  | Readonly<{ kind: 'selected'; id: string; postId: string; order: readonly string[] }>;

const none = { kind: 'none' } as Selection;

const of = (id: string, order: readonly string[], postId = id): Selection => ({ kind: 'selected', id, postId, order });

export const Selection = {
  none,
  of,
  reconcile: (
    selection: Selection,
    ids: readonly string[],
    postIdOf: (id: string) => string = (id) => id,
  ): Selection => {
    if (selection.kind === 'none') return none;
    const selected = (id: string) => of(id, ids, postIdOf(id));
    if (ids.includes(selection.id)) return selected(selection.id);
    const samePost = ids.filter((id) => postIdOf(id) === selection.postId);
    const replaced = samePost.find((id) => !selection.order.includes(id)) ?? samePost[0];
    if (replaced !== undefined) return selected(replaced);
    const index = selection.order.indexOf(selection.id);
    const survives = (id: string) => ids.includes(id);
    const next = selection.order.slice(index + 1).find(survives)
      ?? selection.order.slice(0, index).reverse().find(survives);
    return next === undefined ? none : selected(next);
  },
} as const;

export type ItemBox = Readonly<{ id: string; postId?: string; top: number; bottom: number }>;

export type Viewport = Readonly<{ top: number; bottom: number }>;

export type Direction = 'next' | 'previous';

export type Move =
  | Readonly<{ kind: 'stay' }>
  | Readonly<{ kind: 'scroll'; by: number }>
  | Readonly<{ kind: 'select'; id: string; align: boolean }>;

const PAGE_OVERLAP = 48;
/** 画素の端数で判定がずれないための許容幅 */
const TOLERANCE = 2;

export const isVisible = (box: ItemBox, viewport: Viewport): boolean =>
  box.bottom > viewport.top + TOLERANCE && box.top < viewport.bottom - TOLERANCE;

const select = (box: ItemBox, align = true): Move => ({ kind: 'select', id: box.id, align });

const startFrom = (boxes: readonly ItemBox[], viewport: Viewport): Move => {
  const headed = boxes.find((box) => box.top >= viewport.top - TOLERANCE && isVisible(box, viewport));
  if (headed !== undefined) return select(headed);
  const covering = boxes.find((box) => isVisible(box, viewport));
  if (covering !== undefined) return select(covering, false);
  const nearest = boxes.find((box) => box.top >= viewport.top) ?? boxes.at(-1);
  return nearest === undefined ? { kind: 'stay' } : select(nearest);
};

export const planMove = (
  direction: Direction,
  boxes: readonly ItemBox[],
  selectedId: string | undefined,
  viewport: Viewport,
): Move => {
  const index = boxes.findIndex((box) => box.id === selectedId);
  const current = boxes[index];
  if (current === undefined || !isVisible(current, viewport)) return startFrom(boxes, viewport);
  if (direction === 'previous') {
    const previous = boxes[index - 1];
    if (previous !== undefined) return select(previous);
    return current.top < viewport.top - TOLERANCE ? select(current) : { kind: 'stay' };
  }
  const next = boxes[index + 1];
  const rest = current.bottom - viewport.bottom;
  if (rest > TOLERANCE && (next === undefined || next.top >= viewport.bottom - TOLERANCE)) {
    return { kind: 'scroll', by: Math.min(rest, viewport.bottom - viewport.top - PAGE_OVERLAP) };
  }
  return next === undefined ? { kind: 'stay' } : select(next);
};
