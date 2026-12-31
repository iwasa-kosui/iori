import { ToggleState } from './toggleState.ts';

export type ToggleTask<T> = Readonly<{
  /** 応答を待たずに画面を切り替える。同じ値で繰り返し呼んでも結果は変わらない */
  apply: (value: boolean) => void;
  revert: (confirmed: boolean) => void;
  send: (value: boolean) => Promise<T>;
  commit: (result: T, value: boolean) => void | Promise<void>;
}>;

export type ToggleOutcome =
  | Readonly<{ kind: 'settled' }>
  /** 先に始まった送信が、この指定も引き受けた */
  | Readonly<{ kind: 'queued' }>
  | Readonly<{ kind: 'failed'; value: boolean; error: unknown }>;

/** 同じ対象の送信は1つずつにし、最後に指定した値へ収束させる */
export type LatestToggle<T> = (key: string, value: boolean, task: ToggleTask<T>) => Promise<ToggleOutcome>;

export const onPageLeave = (listener: () => void): void => {
  globalThis.window?.addEventListener('pagehide', listener);
};

export const createLatestToggle = <T>(
  subscribeLeave: (listener: () => void) => void = () => {},
): LatestToggle<T> => {
  type Entry = Readonly<{ state: ToggleState; task: ToggleTask<T> }>;
  const entries = new Map<string, Entry>();

  subscribeLeave(() => {
    for (const { state, task } of entries.values()) {
      const value = ToggleState.unsent(state);
      if (value !== undefined) task.send(value).catch(() => {});
    }
  });

  const run = async (key: string, first: Entry): Promise<ToggleOutcome> => {
    // 待つ間に指定が変わるので、毎回読み直す。画面を移った後は、移った先の画面に反映する
    const latest = (): Entry => entries.get(key) ?? first;
    const step = (transition: (state: ToggleState) => ToggleState): Entry => {
      const { state, task } = latest();
      const next: Entry = { state: transition(state), task };
      entries.set(key, next);
      return next;
    };
    while (!ToggleState.isSettled(latest().state)) {
      const sending = step(ToggleState.send);
      const target = !sending.state.confirmed;
      let result: T;
      try {
        result = await sending.task.send(target);
      } catch (error) {
        const { state, task } = step(ToggleState.reject);
        // 送信中に元の指定へ戻していれば、画面はすでに正しい
        if (ToggleState.isSettled(state)) return { kind: 'settled' };
        task.revert(state.confirmed);
        return { kind: 'failed', value: target, error };
      }
      const accepted = step(ToggleState.accept);
      if (!ToggleState.isSettled(accepted.state)) continue;
      await accepted.task.commit(result, accepted.state.confirmed);
      // 反映を待つ間に指定が変わると、応答の値が画面に残る
      const { state, task } = latest();
      if (!ToggleState.isSettled(state)) task.apply(state.wanted);
    }
    return { kind: 'settled' };
  };

  return async (key, value, task) => {
    const current = entries.get(key);
    const entry: Entry = {
      state: current === undefined ? ToggleState.start(value) : ToggleState.want(current.state, value),
      task,
    };
    entries.set(key, entry);
    task.apply(value);
    if (current !== undefined) return { kind: 'queued' };
    try {
      return await run(key, entry);
    } finally {
      entries.delete(key);
    }
  };
};
