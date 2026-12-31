import type { PostChange } from '../hooks/postChange.ts';

const MAX_SCREENS = 12;
const MAX_ITEMS_PER_SCREEN = 300;
export const MAX_ITEMS = 2000;
const MAX_AGE_MS = 30 * 60 * 1000;

/** url は、同じ画面でもタブなどの URL ごとに分けて残す。path は、画面に1つだけ残す */
export type SavedScope = 'url' | 'path';

/** leaving は画面を離れるとき、left は離れた後に応答が届いたとき */
export type SavedMoment = 'leaving' | 'left';

export type SavedKind<T> = Readonly<{
  scope: SavedScope;
  countOf: (value: T) => number;
  maxItems: number;
  /** 送信中の印などを落とす。保存しないときは undefined を返す */
  toSaved: (value: T, moment: SavedMoment) => T | undefined;
  withPostChange: (value: T, change: PostChange) => T;
}>;

export const savedKind = <T>(overrides: Partial<SavedKind<T>> = {}): SavedKind<T> => ({
  scope: 'url',
  countOf: () => 0,
  maxItems: MAX_ITEMS_PER_SCREEN,
  toSaved: (value) => value,
  withPostChange: (value) => value,
  ...overrides,
});

/** 同じ画面を開き直した後に、前の画面が遅れて届いた応答で上書きしないように、書いた画面を区別する */
export type SavedOwner = symbol;

type SavedValue = Readonly<{ owner: SavedOwner; value: unknown; kind: SavedKind<unknown> }>;
type SavedScreen = Readonly<{ key: string; savedAt: number; values: ReadonlyMap<string, SavedValue> }>;

/** 古い順に並べる */
export type SavedScreens = readonly SavedScreen[];

export type SavedEntry<T> = Readonly<{
  screenKey: string;
  name: string;
  owner: SavedOwner;
  value: T;
  kind: SavedKind<T>;
}>;

const countOfScreen = (screen: SavedScreen): number =>
  [...screen.values.values()].reduce((sum, { kind, value }) => sum + kind.countOf(value), 0);

const maxItemsOfScreen = (screen: SavedScreen): number =>
  Math.max(...[...screen.values.values()].map(({ kind }) => kind.maxItems));

const isFresh = (screen: SavedScreen, now: number): boolean => {
  const age = now - screen.savedAt;
  return age >= 0 && age < MAX_AGE_MS;
};

const withinLimits = (screens: SavedScreens): SavedScreens => {
  const counts = screens.map(countOfScreen);
  let total = counts.reduce((sum, count) => sum + count, 0);
  let dropped = 0;
  while (screens.length - dropped > MAX_SCREENS || total > MAX_ITEMS) {
    total -= counts[dropped] ?? 0;
    dropped += 1;
  }
  return screens.slice(dropped);
};

const withValue = <T>(
  screen: SavedScreen,
  { name, owner, value, kind }: SavedEntry<T>,
  moment: SavedMoment,
): SavedScreen => {
  const others = new Map([...screen.values].filter(([key]) => key !== name));
  const saved = kind.toSaved(value, moment);
  if (saved === undefined) return { ...screen, values: others };
  const next: SavedScreen = {
    ...screen,
    values: new Map([...others, [name, { owner, value: saved, kind: kind as SavedKind<unknown> }]]),
  };
  return countOfScreen(next) > maxItemsOfScreen(next) ? { ...screen, values: others } : next;
};

const read = (screens: SavedScreens, screenKey: string, name: string, now: number): SavedValue | undefined => {
  const screen = screens.find(({ key }) => key === screenKey);
  return screen !== undefined && isFresh(screen, now) ? screen.values.get(name) : undefined;
};

const saveAt = (moment: SavedMoment) => <T>(screens: SavedScreens, entry: SavedEntry<T>, now: number): SavedScreens => {
  const fresh = screens.filter((screen) => isFresh(screen, now));
  const current = fresh.find(({ key }) => key === entry.screenKey);
  const others = fresh.filter((screen) => screen !== current);
  const saved = withValue({ key: entry.screenKey, values: current?.values ?? new Map(), savedAt: now }, entry, moment);
  return withinLimits([...others, saved]);
};

export const SavedScreens = {
  empty: [] as SavedScreens,
  read,
  save: saveAt('leaving'),
  /** 離れた後に届いた値で書き換える。表示の期限は、離れた時刻から数えたまま変えない */
  saveLate: <T>(screens: SavedScreens, entry: SavedEntry<T>, now: number): SavedScreens => {
    const current = screens.find(({ key }) => key === entry.screenKey);
    if (current === undefined || !isFresh(current, now)) return saveAt('left')(screens, entry, now);
    const saved = current.values.get(entry.name);
    if (saved !== undefined && saved.owner !== entry.owner) return screens;
    return withinLimits(screens.map((screen) => screen === current ? withValue(screen, entry, 'left') : screen));
  },
  changePosts: (screens: SavedScreens, change: PostChange): SavedScreens =>
    screens.map((screen) => ({
      ...screen,
      values: new Map(
        [...screen.values].map(([name, saved]) => [
          name,
          { ...saved, value: saved.kind.withPostChange(saved.value, change) },
        ]),
      ),
    })),
} as const;

const SIGNED_OUT = 'signedOut';

/** 残す内容の持ち主。未ログインの画面は公開の内容だけなので残す。だれか分からなければ undefined を返す */
export const screenViewerOf = (userId: string | undefined, isLoggedIn: string | undefined): string | undefined => {
  if (userId !== undefined && userId !== '') return userId;
  return isLoggedIn === 'false' ? SIGNED_OUT : undefined;
};

const readViewerId = (): string | undefined => {
  const { userId, isLoggedIn } = globalThis.document?.getElementById('root')?.dataset ?? {};
  return screenViewerOf(userId, isLoggedIn);
};

export const createScreenStore = (
  now: () => number = () => Date.now(),
  viewerId: () => string | undefined = readViewerId,
) => {
  let screens = SavedScreens.empty;
  let epoch = 0;
  const listeners = new Set<(change: PostChange) => void>();
  const keyFor = (screenKey: string): string | undefined => {
    const viewer = viewerId();
    return viewer === undefined ? undefined : JSON.stringify([viewer, screenKey]);
  };
  const write = (transition: typeof SavedScreens.save) => <T>(entry: SavedEntry<T>, savedIn: number): void => {
    const screenKey = keyFor(entry.screenKey);
    // 破棄する前から表示していた画面には、前の利用者の投稿が残っている
    if (screenKey === undefined || savedIn !== epoch) return;
    screens = transition(screens, { ...entry, screenKey }, now());
  };

  return {
    epoch: (): number => epoch,
    read: <T>(screenKey: string, name: string, owner?: SavedOwner): Readonly<{ value: T }> | undefined => {
      const key = keyFor(screenKey);
      const saved = key === undefined ? undefined : SavedScreens.read(screens, key, name, now());
      if (saved === undefined || (owner !== undefined && saved.owner !== owner)) return undefined;
      return { value: saved.value as T };
    },
    has: (screenKey: string): boolean => {
      const key = keyFor(screenKey);
      return screens.some((screen) => screen.key === key && isFresh(screen, now()));
    },
    save: write(SavedScreens.save),
    saveLate: write(SavedScreens.saveLate),
    changePosts: (change: PostChange): void => {
      screens = SavedScreens.changePosts(screens, change);
      for (const listener of listeners) listener(change);
    },
    subscribe: (listener: (change: PostChange) => void): () => void => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: (): void => {
      screens = SavedScreens.empty;
      epoch += 1;
    },
  } as const;
};

export type ScreenStore = ReturnType<typeof createScreenStore>;

export const screenStore = createScreenStore();
