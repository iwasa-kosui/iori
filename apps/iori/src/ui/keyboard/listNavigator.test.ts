import { describe, expect, it, vi } from 'vitest';

import { createListNavigator, type ListView } from './listNavigator.ts';

const HEIGHT = 300;

const createView = (initial: readonly string[]) => {
  let ids = initial;
  const postIds = new Map<string, string>();
  let scrollY = 0;
  let marked: string | undefined;
  const click = vi.fn((_id: string, _action: string) => true);
  const view: ListView = {
    boxes: () =>
      ids.map((id, index) => {
        const top = 10 + index * HEIGHT - scrollY;
        return { id, postId: postIds.get(id), top, bottom: top + HEIGHT - 12 };
      }),
    viewport: () => ({ top: 10, bottom: 810 }),
    scrollBy: (delta) => {
      scrollY += delta;
      return true;
    },
    mark: (id) => {
      marked = id;
    },
    unmark: () => {
      marked = undefined;
    },
    click,
  };
  return {
    view,
    click,
    marked: () => marked,
    setIds: (next: readonly string[]) => {
      ids = next;
    },
    repost: (id: string, postId: string) => {
      postIds.set(id, postId);
    },
    wheel: (delta: number) => {
      scrollY += delta;
    },
  };
};

const posts = Array.from({ length: 10 }, (_, index) => `p${index}`);

describe('createListNavigator', () => {
  it('続けて押した分だけ進む', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);

    for (let i = 0; i < 8; i++) navigator.move('next');

    expect(list.marked()).toBe('p7');
  });

  it('新しい投稿が先頭に入っても、操作の対象は変わらない', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);
    navigator.move('next');
    navigator.move('next');

    list.setIds(['new', ...posts]);
    list.wheel(HEIGHT);
    navigator.sync();
    navigator.act('like');

    expect(list.click).toHaveBeenCalledWith('p1', 'like');
  });

  it('選択中の投稿が消えたら次へ移す', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);
    navigator.move('next');

    list.setIds(posts.slice(1));
    navigator.sync();

    expect(list.marked()).toBe('p1');
  });

  it('読み進めた後の j は、先頭へ戻らない', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);
    navigator.move('next');

    list.wheel(HEIGHT * 5);
    navigator.move('next');

    expect(list.marked()).toBe('p5');
  });

  it('画面の外にある投稿は操作しない', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);
    navigator.move('next');
    list.wheel(HEIGHT * 5);

    expect(navigator.act('like')).toBe(false);
    expect(list.click).not.toHaveBeenCalled();
  });

  it('自分のリポストの行が元の投稿の行に置き換わっても、同じ投稿にいいねを送る', () => {
    const list = createView(['r1', 'p2']);
    list.repost('r1', 'p1');
    const navigator = createListNavigator(list.view);
    navigator.jump('top');

    list.setIds(['p1', 'p2']);
    navigator.sync();
    navigator.act('like');

    expect(list.click).toHaveBeenCalledExactlyOnceWith('p1', 'like');
  });

  it('選択が無ければ操作しない', () => {
    const list = createView(posts);

    expect(createListNavigator(list.view).act('like')).toBe(false);
    expect(list.click).not.toHaveBeenCalled();
  });

  it('先頭と末尾へ移る', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);

    navigator.jump('bottom');
    expect(list.marked()).toBe('p9');
    navigator.jump('top');
    expect(list.marked()).toBe('p0');
  });

  it('選択を外すと枠を消し、外すものが無ければ false を返す', () => {
    const list = createView(posts);
    const navigator = createListNavigator(list.view);
    navigator.move('next');

    expect(navigator.clear()).toBe(true);
    expect(list.marked()).toBeUndefined();
    expect(navigator.clear()).toBe(false);
  });
});
