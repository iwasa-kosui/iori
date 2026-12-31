import { vi } from 'vitest';

const OBSERVERS = ['IntersectionObserver', 'MutationObserver', 'ResizeObserver'] as const;

export type PageActivity = Readonly<{
  /** 動いている listener、observer、timer を並べる。同じ画面を何度外しても増えないことを比べるのに使う */
  list: () => readonly string[];
}>;

/** 画面全体に登録されたものを数える。timer は vi.useFakeTimers() の中で数える */
export const trackPageActivity = (): PageActivity => {
  // jsdom は最初の querySelector で自分用の listener を登録する
  document.querySelector('*');
  const listeners = new Map<EventTarget, Map<string, Set<unknown>>>(
    [window, document, document.documentElement, document.body].map((target) => [target, new Map()]),
  );
  const keyOf = (type: string, options: unknown): string => {
    const capture = typeof options === 'object' && options !== null
      ? (options as AddEventListenerOptions).capture === true
      : options === true;
    return capture ? `${type}(capture)` : type;
  };
  for (const [target, byKey] of listeners) {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    target.addEventListener = (...args: Parameters<EventTarget['addEventListener']>) => {
      const key = keyOf(args[0], args[2]);
      byKey.set(key, (byKey.get(key) ?? new Set()).add(args[1]));
      add(...args);
    };
    target.removeEventListener = (...args: Parameters<EventTarget['removeEventListener']>) => {
      byKey.get(keyOf(args[0], args[2]))?.delete(args[1]);
      remove(...args);
    };
  }

  const observing = new Map<object, string>();
  for (const name of OBSERVERS) {
    vi.stubGlobal(
      name,
      class {
        observe() {
          observing.set(this, name);
        }
        unobserve() {
          observing.delete(this);
        }
        disconnect() {
          observing.delete(this);
        }
        takeRecords() {
          return [];
        }
      },
    );
  }

  return {
    list: () =>
      [
        ...[...listeners.values()].flatMap((byKey) =>
          [...byKey].flatMap(([key, registered]) => [...registered].map(() => `listener:${key}`))
        ),
        ...[...observing.values()].map((name) => `observer:${name}`),
        ...Array.from({ length: vi.getTimerCount() }, () => 'timer'),
      ].sort(),
  };
};
