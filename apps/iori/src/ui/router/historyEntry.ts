/** 履歴の state に残す、その履歴の目印と順番 */
export type HistoryEntry = Readonly<{ key: string; index: number }>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export const HistoryEntry = {
  first: (key: string): HistoryEntry => ({ key, index: 0 }),
  next: (entry: HistoryEntry, key: string): HistoryEntry => ({ key, index: entry.index + 1 }),
  parse: (state: unknown): HistoryEntry | undefined =>
    isRecord(state) && typeof state.key === 'string' && Number.isInteger(state.index)
      ? { key: state.key, index: state.index as number }
      : undefined,
  /** from から to へ戻る・進むときの、history.go に渡す数 */
  steps: (from: HistoryEntry, to: HistoryEntry): number => to.index - from.index,
} as const;

export const newEntryKey = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
