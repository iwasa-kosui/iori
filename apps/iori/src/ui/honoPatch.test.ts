// @vitest-environment jsdom
import { createContext, memo, Suspense, use, useContext, useEffect, useLayoutEffect, useState } from 'hono/jsx';
import { createElement, createPortal, flushSync, type JSXNode } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Root = ReturnType<typeof createRoot>;
type Children = Readonly<{ children?: unknown }>;

const h = createElement as (tag: unknown, props: Record<string, unknown>, ...children: unknown[]) => JSXNode;

let frameCallbacks: Array<() => void> = [];

const runFrame = () => {
  const callbacks = frameCallbacks;
  frameCallbacks = [];
  callbacks.forEach((callback) => callback());
};

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    runFrame();
  }
};

const mount = (): Readonly<{ host: HTMLElement; root: Root }> => {
  const host = document.createElement('div');
  document.body.append(host);
  return { host, root: createRoot(host) };
};

const leaveFor = (root: Root, text: string) => flushSync(() => root.render(h('p', { key: 'next' }, text)));

// patch を外してよい条件は patches/README.md にある
describe('hono の patch', () => {
  beforeEach(() => {
    frameCallbacks = [];
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frameCallbacks.push(callback));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('外した画面に setState が何回届いても、その画面は現れず effect も動かない', async () => {
    const { host, root } = mount();
    const effect = vi.fn();
    const cleanup = vi.fn();
    let setCount: (count: number) => void = () => {};
    const Screen = () => {
      const [count, set] = useState(0);
      setCount = set;
      useEffect(() => {
        effect();
        return cleanup;
      }, []);
      return h('p', {}, `old${count}`);
    };
    root.render(h(Screen, { key: 'screen' }));
    await settle();

    leaveFor(root, 'new');
    const shown: Array<string | null> = [];
    for (const count of [1, 2, 3]) {
      setCount(count);
      await settle();
      shown.push(host.textContent);
    }

    expect(shown).toEqual(['new', 'new', 'new']);
    expect(effect).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('次のフレームより前に外した画面の effect は動かない', async () => {
    const { root } = mount();
    const effect = vi.fn();
    const Screen = () => {
      useEffect(() => effect(), []);
      return h('p', {}, 'old');
    };
    root.render(h(Screen, { key: 'screen' }));

    leaveFor(root, 'new');
    await settle();

    expect(effect).not.toHaveBeenCalled();
  });

  it('layoutEffect の中で setState しても、effect は1回だけ動き、外すと後片付けする', async () => {
    const { root } = mount();
    const effect = vi.fn();
    const cleanup = vi.fn();
    const Screen = () => {
      const [count, setCount] = useState(0);
      useLayoutEffect(() => setCount(1), []);
      useEffect(() => {
        effect();
        return cleanup;
      }, []);
      return h('p', {}, count);
    };
    root.render(h(Screen, { key: 'screen' }));
    await settle();
    expect(effect).toHaveBeenCalledTimes(1);

    leaveFor(root, 'new');

    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('次のフレームより前に依存値が変わっても、前の effect を後片付けする', async () => {
    const { root } = mount();
    const active = new Set<number>();
    const Screen = () => {
      const [count, setCount] = useState(0);
      useLayoutEffect(() => setCount(1), []);
      useEffect(() => {
        active.add(count);
        return () => active.delete(count);
      }, [count]);
      return h('p', {}, count);
    };
    root.render(h(Screen, { key: 'screen' }));
    await settle();
    expect([...active]).toEqual([1]);

    leaveFor(root, 'new');

    expect([...active]).toEqual([]);
  });

  it('Suspense の待ちから戻った部品に、setState が届く', async () => {
    const { host, root } = mount();
    let finish: () => void = () => {};
    const pending = new Promise<void>((resolve) => (finish = resolve));
    let suspend: (waits: boolean) => void = () => {};
    let setPlain: (count: number) => void = () => {};
    let setMemoized: (count: number) => void = () => {};
    const Plain = () => {
      const [count, set] = useState(0);
      setPlain = set;
      return h('em', {}, count);
    };
    const Inner = () => {
      const [count, set] = useState(0);
      setMemoized = set;
      return h('b', {}, count);
    };
    const Memoized = memo(() => h(Inner, {}));
    const Waiter = ({ waits }: Readonly<{ waits: boolean }>) => {
      if (waits) use(pending);
      return null;
    };
    const Screen = () => {
      const [waits, set] = useState(false);
      suspend = set;
      return h(
        Suspense,
        { fallback: h('u', {}, 'wait') },
        h(Plain, {}),
        h(Memoized, {}),
        h(Waiter, { waits }),
      );
    };
    root.render(h(Screen, {}));
    await settle();
    suspend(true);
    await settle();
    expect(host.innerHTML).toBe('<u>wait</u>');

    finish();
    await settle();
    setPlain(5);
    setMemoized(6);
    await settle();

    expect(host.innerHTML).toBe('<em>5</em><b>6</b>');
  });

  it('外した画面に setState が届いても、context の値は Provider の外に漏れない', async () => {
    const { root } = mount();
    const Context = createContext('none');
    let setCount: (count: number) => void = () => {};
    const Screen = () => {
      const [count, set] = useState(0);
      setCount = set;
      return h('p', {}, useContext(Context), count);
    };
    root.render(h(Context.Provider, { key: 'screen', value: 'leaked' }, h(Screen, {})));
    await settle();

    leaveFor(root, 'new');
    setCount(1);
    await settle();
    const outside = mount();
    outside.root.render(h(() => h('p', {}, useContext(Context)), {}));

    expect(outside.host.textContent).toBe('none');
  });

  describe('親が children として受け取った部品', () => {
    const mountLoaded = async () => {
      const { host, root } = mount();
      const handles = {
        setLoaded: (_: string) => {},
        setOpen: (_: boolean) => {},
        setTitle: (_: string) => {},
      };
      const Content = () => {
        const [loaded, set] = useState('');
        handles.setLoaded = set;
        return loaded === '' ? h('i', {}, 'loading') : h('b', {}, loaded);
      };
      const Panel = ({ children }: Children) => {
        const [open, setOpen] = useState(true);
        const [title, setTitle] = useState('t');
        Object.assign(handles, { setOpen, setTitle });
        return h('div', { title }, open ? children : null);
      };
      root.render(h(Panel, {}, h(Content, {})));
      await settle();
      handles.setLoaded('first');
      await settle();
      return { host, handles };
    };

    it('隠して再び表示した後も、setState で更新される', async () => {
      const { host, handles } = await mountLoaded();

      handles.setOpen(false);
      await settle();
      handles.setOpen(true);
      await settle();
      handles.setLoaded('second');
      await settle();

      expect(host.innerHTML).toBe('<div title="t"><b>second</b></div>');
    });

    it('親だけを描画し直しても、state を失わない', async () => {
      const { host, handles } = await mountLoaded();

      handles.setTitle('changed');
      await settle();

      expect(host.innerHTML).toBe('<div title="changed"><b>first</b></div>');
    });
  });

  it('画面を外すときは最上位の要素だけを切り離し、portal の中身は個別に消す', async () => {
    const { host, root } = mount();
    const outside = document.createElement('div');
    document.body.append(outside);
    root.render(
      h(
        'section',
        { key: 'screen' },
        h('ul', {}, h('li', {}, 'a'), h('li', {}, 'b')),
        createPortal(h('span', {}, 'portal'), outside),
      ),
    );
    await settle();
    expect(outside.innerHTML).toBe('<span>portal</span>');
    const removed: string[] = [];
    vi.spyOn(Element.prototype, 'remove').mockImplementation(function(this: Element) {
      removed.push(this.localName);
      this.parentNode?.removeChild(this);
    });

    leaveFor(root, 'new');
    vi.restoreAllMocks();

    expect(removed.sort()).toEqual(['section', 'span']);
    expect(host.innerHTML).toBe('<p>new</p>');
    expect(outside.innerHTML).toBe('');
  });
});
