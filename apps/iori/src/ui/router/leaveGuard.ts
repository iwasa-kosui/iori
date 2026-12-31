type Ask = () => Promise<boolean>;

const guards = new Map<symbol, Ask>();
let isReleased = false;

/** ほかの画面へ移る前の確認。確認の部品を使わない画面に部品を読み込ませないように、尋ね方は登録する側が渡す */
export const leaveGuard = {
  add: (ask: Ask): () => void => {
    const guard = Symbol('leaveGuard');
    guards.set(guard, ask);
    isReleased = false;
    return () => {
      guards.delete(guard);
    };
  },
  isActive: (): boolean => !isReleased && guards.size > 0,
  confirm: async (): Promise<boolean> => await [...guards.values()].at(-1)?.() ?? true,
  isReleased: (): boolean => isReleased,
  /** 移動を確認した後や利用者が変わった後の読み直しで、もう一度確認させない */
  release: (): void => {
    isReleased = true;
  },
} as const;
