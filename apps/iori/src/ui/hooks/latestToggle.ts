export type ToggleTask<T> = Readonly<{
  /** 応答を待たずに画面を切り替える。同じ値で繰り返し呼んでも結果は変わらない */
  apply: (value: boolean) => void;
  revert: (confirmed: boolean) => void;
  send: (value: boolean) => Promise<T>;
  commit: (result: T, value: boolean) => void | Promise<void>;
}>;

/** 同じ対象の送信は1つずつにし、最後に指定した値へ収束させる */
export type LatestToggle = <T>(key: string, value: boolean, task: ToggleTask<T>) => Promise<void>;

export const createLatestToggle = (): LatestToggle => {
  const wanted = new Map<string, boolean>();
  return async <T>(key: string, value: boolean, task: ToggleTask<T>): Promise<void> => {
    const isSending = wanted.has(key);
    wanted.set(key, value);
    task.apply(value);
    if (isSending) return;
    let confirmed = !value;
    try {
      while (wanted.get(key) !== confirmed) {
        const target = !confirmed;
        let result: T;
        try {
          result = await task.send(target);
        } catch (error) {
          // 送信中に元の指定へ戻していれば、画面はすでに正しい
          if (wanted.get(key) === confirmed) return;
          task.revert(confirmed);
          throw error;
        }
        confirmed = target;
        if (wanted.get(key) !== confirmed) continue;
        await task.commit(result, confirmed);
        // 反映を待つ間に指定が変わると、応答の値が画面に残る
        if (wanted.get(key) !== confirmed) task.apply(!confirmed);
      }
    } finally {
      wanted.delete(key);
    }
  };
};
