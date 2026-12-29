// DOM の無い環境でフックを使う部品を呼ぶための代役。state と ref は render をまたいで保つ
let slots: unknown[] = [];
let cursor = 0;
let effects: Array<() => unknown> = [];

const slot = <T>(initial: T | (() => T)): number => {
  const index = cursor++;
  if (!(index in slots)) slots[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
  return index;
};

export const hookStubs = {
  useState: <T>(initial: T | (() => T)) => {
    const index = slot(initial);
    const set = (next: T | ((current: T) => T)) => {
      slots[index] = typeof next === 'function' ? (next as (current: T) => T)(slots[index] as T) : next;
    };
    return [slots[index] as T, set] as const;
  },
  useRef: <T>(initial: T) => {
    const index = slot(() => ({ current: initial }));
    return slots[index] as { current: T };
  },
  useCallback: <T>(callback: T) => callback,
  useEffect: (effect: () => unknown) => void effects.push(effect),
};

export const resetHooks = (): void => {
  slots = [];
  effects = [];
};

export const render = <T>(component: () => T): T => {
  cursor = 0;
  effects = [];
  return component();
};

export const hookEffects = (): ReadonlyArray<() => unknown> => effects;

type Node = Readonly<{ tag: unknown; props: Record<string, unknown>; children: unknown }>;

/** 描画の結果から、条件に合う最初の要素を探す。子の部品は展開しない */
export const findNode = (node: unknown, matches: (node: Node) => boolean): Node | undefined => {
  if (Array.isArray(node)) return node.map((child) => findNode(child, matches)).find((found) => found !== undefined);
  if (typeof node !== 'object' || node === null || !('tag' in node)) return undefined;
  const current = node as Node;
  return matches(current) ? current : findNode(current.children, matches);
};
