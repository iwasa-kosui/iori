import { createContext, useContext, useLayoutEffect, useState } from 'hono/jsx';

import { type SavedKind, savedKind, type SavedScope, screenStore } from './screenStore.ts';

/** 表示中の画面のパス。次の画面を待つ間は、URL が先に変わる */
export const ScreenPath = createContext<string | undefined>(undefined);

type PageUrl = Readonly<{ pathname: string; search: string }>;

export const screenKeyOf = (screenPath: string, url: PageUrl, scope: SavedScope): string | undefined => {
  // 設定のメニューは、設定の中のどのページでも同じものを出す
  if (scope === 'path') return /^\/settings(\/|$)/.test(screenPath) ? '/settings' : screenPath;
  return url.pathname === screenPath ? `${screenPath}${url.search}` : undefined;
};

type Action<T> = T | ((current: T) => T);

const resolve = <T>(action: Action<T>, current: T): T =>
  typeof action === 'function' ? (action as (current: T) => T)(current) : action;

const createSlot = <T>(
  name: string | undefined,
  kind: SavedKind<T>,
  initial: () => T,
  firstKey: string | undefined,
) => {
  let trim: (value: T) => T = (value) => value;
  const owner = Symbol(name);
  const epoch = screenStore.epoch();
  const restored = name === undefined || firstKey === undefined ? undefined : screenStore.read<T>(firstKey, name);
  let screenKey = firstKey;
  let isShown = true;
  let latest = restored === undefined ? initial() : restored.value;
  let render: (value: T) => void = () => {};
  const fits = (value: T): boolean => kind.countOf(value) <= kind.maxItems;
  // 上限を超えた一覧は、カーソルと食い違わないように、超える前の一覧を保存する
  let fitting: Readonly<{ value: T }> | undefined = fits(latest) ? { value: latest } : undefined;

  const show = (value: T) => {
    latest = value;
    if (fits(value)) fitting = { value };
    render(value);
  };
  const entry = (value: T) =>
    name === undefined || screenKey === undefined ? undefined : { screenKey, name, owner, value, kind };

  return {
    first: latest,
    isRestored: restored !== undefined,
    renderWith: (next: (value: T) => void, nextTrim: ((value: T) => T) | undefined) => {
      render = next;
      if (nextTrim !== undefined) trim = nextTrim;
    },
    set: (action: Action<T>): void => {
      if (isShown) {
        show(resolve(action, latest));
        return;
      }
      if (name === undefined || screenKey === undefined) return;
      // 離れた後のいいねなどは、保存した値にだけ反映されている
      const saved = screenStore.read<T>(screenKey, name, owner);
      latest = resolve(action, saved === undefined ? latest : saved.value);
      const late = entry(latest);
      if (late !== undefined) screenStore.saveLate(late, epoch);
    },
    changePosts: (change: Parameters<SavedKind<T>['withPostChange']>[1]): void => {
      if (fitting !== undefined && fitting.value !== latest) {
        fitting = { value: kind.withPostChange(fitting.value, change) };
      }
      const next = kind.withPostChange(latest, change);
      if (next !== latest) show(next);
    },
    enter: (key: string | undefined): void => {
      isShown = true;
      screenKey = key ?? screenKey;
    },
    leave: (): void => {
      isShown = false;
      const trimmed = trim(latest);
      const kept = fits(trimmed) ? { value: trimmed } : fitting;
      const saved = kept === undefined ? undefined : entry(kept.value);
      if (saved !== undefined) screenStore.save(saved, epoch);
    },
  };
};

const plain = savedKind<unknown>();

/** 3つ目は、残した値から始めたかどうか。name と kind は、最初の描画の後に変えても反映しない */
export const useScreenState = <T>(
  name: string | undefined,
  initial: () => T,
  kind: SavedKind<T> = plain as SavedKind<T>,
  /** 画面を離れるときに、残す分だけに切り詰める */
  trimOnLeave?: (value: T) => T,
): readonly [T, (action: Action<T>) => void, boolean] => {
  const url: PageUrl | undefined = globalThis.window?.location;
  const screenPath = useContext(ScreenPath) ?? url?.pathname;
  const key = screenPath === undefined || url === undefined ? undefined : screenKeyOf(screenPath, url, kind.scope);
  const [slot] = useState(() => createSlot(name, kind, initial, key));
  const [value, setValue] = useState<T>(() => slot.first);
  slot.renderWith((next) => setValue(() => next), trimOnLeave);

  useLayoutEffect(() => {
    slot.enter(key);
    return slot.leave;
  }, [key]);
  useLayoutEffect(() => screenStore.subscribe(slot.changePosts), []);

  return [value, slot.set, slot.isRestored];
};
