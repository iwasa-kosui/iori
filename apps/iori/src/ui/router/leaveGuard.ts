type Ask = () => Promise<boolean>;

const guards = new Map<symbol, Ask>();
/** 画面内の移動では消えないが、読み直すと消える変更の確認 */
const reloadGuards = new Map<symbol, Ask>();
let isReleased = false;

const addTo = (registered: Map<symbol, Ask>) => (ask: Ask): () => void => {
  const guard = Symbol('leaveGuard');
  registered.set(guard, ask);
  isReleased = false;
  return () => {
    registered.delete(guard);
  };
};

const askLatest = async (registered: ReadonlyMap<symbol, Ask>): Promise<boolean> =>
  await [...registered.values()].at(-1)?.() ?? true;

/** ほかの画面へ移る前の確認。確認の部品を使わない画面に部品を読み込ませないように、尋ね方は登録する側が渡す */
export const leaveGuard = {
  add: addTo(guards),
  addForReload: addTo(reloadGuards),
  isActive: (): boolean => !isReleased && guards.size > 0,
  confirm: (): Promise<boolean> => askLatest(guards),
  confirmReload: (): Promise<boolean> => askLatest(reloadGuards),
  isReleased: (): boolean => isReleased,
  /** 移動を確認した後や利用者が変わった後の読み直しで、もう一度確認させない */
  release: (): void => {
    isReleased = true;
  },
} as const;
