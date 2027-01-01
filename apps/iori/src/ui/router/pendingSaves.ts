export type SaveOutcome = 'saved' | 'failed' | 'timedOut';

const saves = new Set<Promise<boolean>>();

/** 送信中の自動保存。画面を移った後も数える */
export const pendingSaves = {
  /** save は、保存できたら true を返す */
  track: (save: Promise<boolean>): void => {
    saves.add(save);
    void save.finally(() => saves.delete(save));
  },
  isActive: (): boolean => saves.size > 0,
  settle: async (limitMs: number): Promise<SaveOutcome> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<SaveOutcome>((resolve) => {
      timer = setTimeout(() => resolve('timedOut'), limitMs);
    });
    const all = Promise.all(saves).then((results): SaveOutcome => results.every(Boolean) ? 'saved' : 'failed');
    const outcome = await Promise.race([all, limit]);
    clearTimeout(timer);
    return outcome;
  },
} as const;
