import type { ItemBox, Viewport } from './selection.ts';
import { type Direction, isVisible, planMove, Selection } from './selection.ts';
import type { CommandId } from './shortcuts.ts';

export type ListView = Readonly<{
  boxes: () => readonly ItemBox[];
  viewport: () => Viewport;
  scrollBy: (delta: number) => boolean;
  // 一覧の中身が変わっただけのときは、操作中の要素からフォーカスを奪わない
  mark: (id: string, takeFocus: boolean) => void;
  unmark: () => void;
  click: (id: string, action: CommandId) => boolean;
}>;

export type ListNavigator = Readonly<{
  move: (direction: Direction) => boolean;
  jump: (end: 'top' | 'bottom') => boolean;
  act: (action: CommandId) => boolean;
  clear: () => boolean;
  sync: () => void;
}>;

export const createListNavigator = (view: ListView): ListNavigator => {
  let selection = Selection.none;

  const select = (id: string, align: boolean) => {
    const boxes = view.boxes();
    selection = Selection.of(id, boxes.map((box) => box.id), boxes.find((box) => box.id === id)?.postId);
    view.mark(id, true);
    const box = view.boxes().find((item) => item.id === id);
    if (align && box !== undefined) view.scrollBy(box.top - view.viewport().top);
  };

  return {
    move: (direction) => {
      const boxes = view.boxes();
      const selectedId = selection.kind === 'selected' ? selection.id : undefined;
      const move = planMove(direction, boxes, selectedId, view.viewport());
      if (move.kind === 'select') select(move.id, move.align);
      if (move.kind === 'scroll' && !view.scrollBy(move.by)) {
        // ページの末尾でこれ以上動けないときは、次の項目へ移る
        const next = boxes[boxes.findIndex((box) => box.id === selectedId) + 1];
        if (next !== undefined) select(next.id, true);
      }
      return boxes.length > 0;
    },
    jump: (end) => {
      const boxes = view.boxes();
      const box = end === 'top' ? boxes[0] : boxes.at(-1);
      if (box === undefined) return false;
      select(box.id, true);
      return true;
    },
    act: (action) => {
      if (selection.kind === 'none') return false;
      const { id } = selection;
      const box = view.boxes().find((item) => item.id === id);
      // 見えていない投稿に、いいねなどを送らない
      if (box === undefined || !isVisible(box, view.viewport())) return false;
      return view.click(id, action);
    },
    clear: () => {
      if (selection.kind === 'none') return false;
      selection = Selection.none;
      view.unmark();
      return true;
    },
    sync: () => {
      if (selection.kind === 'none') return;
      const boxes = view.boxes();
      const postIds = new Map(boxes.map((box) => [box.id, box.postId ?? box.id]));
      selection = Selection.reconcile(selection, boxes.map((box) => box.id), (id) => postIds.get(id) ?? id);
      if (selection.kind === 'none') view.unmark();
      else view.mark(selection.id, false);
    },
  };
};
