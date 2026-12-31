// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MAX_ITEMS, savedKind, screenStore } from './screenStore.ts';
import { pushScreenUrl } from './screenUrl.ts';
import { ScreenPath, useScreenState } from './useScreenState.ts';

type List = readonly number[];
type Setter = (action: List | ((current: List) => List)) => void;

const listKind = savedKind<List>({
  countOf: (list) => list.length,
  withPostChange: (list, change) =>
    change.kind === 'statusRemoved' ? list.filter((id) => `${id}` !== change.postId) : list,
});

let root: ReturnType<typeof createRoot>;
let shown: List;
let setShown: Setter;
let isRestored: boolean;
let rerender: () => void;

const Screen = () => {
  const [list, setList, restored] = useScreenState<List>('test:list', () => [0], listKind);
  const [, setCount] = useScreenState<number>(undefined, () => 0);
  shown = list;
  setShown = setList;
  isRestored = restored;
  rerender = () => setCount((count) => count + 1);
  return createElement('p', {}, list.join());
};

let visits = 0;
const open = (url: string, Shown: () => unknown = Screen) => {
  window.history.pushState(null, '', url);
  const { pathname } = window.location;
  visits += 1;
  flushSync(() =>
    root.render(
      createElement(
        ScreenPath.Provider as never,
        { key: `visit-${visits}`, value: pathname },
        createElement(Shown as never, {}),
      ) as never,
    )
  );
  return setShown;
};
const flush = () => new Promise((resolve) => setTimeout(resolve));
const range = (count: number): List => Array.from({ length: count }, (_, index) => index);

describe('useScreenState', () => {
  beforeEach(() => {
    screenStore.clear();
    document.body.innerHTML = '<div id="root" data-user-id="user-1"></div>';
    root = createRoot(document.getElementById('root')!);
  });

  afterEach(() => root.unmount());

  it('画面を離れて戻ると、離れたときの値から始める', () => {
    open('/likes')([1, 2]);
    open('/bookmarks');
    expect([shown, isRestored]).toEqual([[0], false]);

    open('/likes');

    expect([shown, isRestored]).toEqual([[1, 2], true]);
  });

  it('同じ画面でも、URL の検索部分ごとに分ける', async () => {
    open('/likes')([1]);
    pushScreenUrl('/likes?source=bluesky');
    rerender();
    await flush();
    setShown([1, 2]);
    open('/bookmarks');

    open('/likes');
    expect(shown).toEqual([1]);
    open('/likes?source=bluesky');
    expect(shown).toEqual([1, 2]);
  });

  it('次の画面を待つ間に URL が先に変わっても、元の画面の値として残す', async () => {
    open('/likes')([1]);
    window.history.pushState(null, '', '/bookmarks');
    rerender();
    await flush();
    open('/bookmarks');
    expect(shown).toEqual([0]);

    open('/likes');

    expect(shown).toEqual([1]);
  });

  it('離れた後の setter は、次の画面を変えず、離れた画面の保存先だけを変える', async () => {
    const setLikes = open('/likes');
    setLikes([1]);
    open('/bookmarks');

    setLikes((current) => [...current, 2]);
    await flush();
    expect(shown).toEqual([0]);

    open('/likes');
    expect(shown).toEqual([1, 2]);
  });

  it('離れた後の setter は、離れている間に反映された投稿の変更を消さない', () => {
    const setLikes = open('/likes');
    setLikes([1, 2]);
    open('/bookmarks');

    screenStore.changePosts({ kind: 'statusRemoved', postId: '1' });
    setLikes((current) => [...current, 3]);

    open('/likes');
    expect(shown).toEqual([2, 3]);
  });

  it('表示中の画面にも、投稿の変更を反映する', async () => {
    open('/likes')([1, 2]);

    screenStore.changePosts({ kind: 'statusRemoved', postId: '1' });
    await flush();

    expect(document.getElementById('root')!.textContent).toBe('2');
  });

  it('300件を超えて読み込んだ一覧は、超える前の一覧に投稿の変更を反映して残す', async () => {
    const setList = open('/likes');
    setList(range(290));
    setList(range(310));
    screenStore.changePosts({ kind: 'statusRemoved', postId: '5' });
    await flush();
    expect(shown).toHaveLength(309);
    open('/bookmarks');

    open('/likes');

    expect(shown).toEqual(range(290).filter((id) => id !== 5));
  });

  it('値を undefined に戻して離れると、前に残した値を消す', () => {
    let setDraft: (value: string | undefined) => void = () => {};
    let draft: string | undefined;
    const Draft = () => {
      [draft, setDraft] = useScreenState<string | undefined>('test:draft', () => undefined);
      return null;
    };
    open('/articles/1', Draft);
    setDraft('書きかけ');
    open('/likes');
    open('/articles/1', Draft);
    expect(draft).toBe('書きかけ');
    setDraft(undefined);
    open('/likes');

    open('/articles/1', Draft);

    expect(draft).toBeUndefined();
  });

  it('離れた後に値を undefined に戻しても、残した値を消す', () => {
    let setDraft: (value: string | undefined) => void = () => {};
    let draft: string | undefined;
    const Draft = () => {
      [draft, setDraft] = useScreenState<string | undefined>('test:draft', () => undefined);
      return null;
    };
    open('/articles/1', Draft);
    setDraft('書きかけ');
    open('/likes');
    setDraft(undefined);

    open('/articles/1', Draft);

    expect(draft).toBeUndefined();
  });

  it('上限に収まる一覧が一度も無ければ、何も残さない', () => {
    const copyKind = savedKind<List>({ countOf: (list) => list.length, toSaved: (list) => [...list] });
    const Large = () => {
      [shown, , isRestored] = useScreenState<List>('test:large', () => range(310), copyKind);
      return null;
    };
    open('/likes', Large);
    open('/bookmarks');

    open('/likes', Large);

    expect(isRestored).toBe(false);
  });

  it('破棄した後に離れた画面は残さない', () => {
    open('/likes')([1]);

    screenStore.clear();
    open('/bookmarks');
    open('/likes');

    expect(shown).toEqual([0]);
  });

  it('離れるときに切り詰めた値を保存し、ほかの画面の保存を上限で捨てない', () => {
    const largeKind = savedKind<List>({ countOf: (list) => list.length, maxItems: MAX_ITEMS });
    const Large = () => {
      const [, setList] = useScreenState<List>('test:large', () => [], largeKind, (list) => list.slice(0, 300));
      setShown = setList;
      return null;
    };
    open('/likes')(range(200));
    open('/bookmarks');
    open('/', Large)(range(MAX_ITEMS - 100));
    open('/bookmarks');

    open('/likes');

    expect(shown).toHaveLength(200);
  });
});
