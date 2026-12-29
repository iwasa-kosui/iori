import { hasChanges } from './hasChanges.ts';

export type AutoSaveNotice =
  | Readonly<{ kind: 'saved' }>
  | Readonly<{ kind: 'error'; message: string }>;

export type AutoSave<T> = Readonly<{
  saved: T;
  desired: T;
  sending: Readonly<{ value: T }> | undefined;
  notice: AutoSaveNotice | undefined;
}>;

const init = <T>(value: T): AutoSave<T> => ({ saved: value, desired: value, sending: undefined, notice: undefined });

const change = <T>(state: AutoSave<T>, desired: T): AutoSave<T> => ({ ...state, desired, notice: undefined });

/** 送信中でなく、保存済みの値と違うときだけ、次の送信を始める */
const start = <T>(state: AutoSave<T>): AutoSave<T> =>
  state.sending === undefined && hasChanges(state.saved, state.desired)
    ? { ...state, sending: { value: state.desired } }
    : state;

const isSuperseded = <T>(state: AutoSave<T>): boolean =>
  state.sending !== undefined && hasChanges(state.sending.value, state.desired);

// 送信中に別の値を選んでいたら、古い応答で画面の値を上書きしない
const succeed = <T>(state: AutoSave<T>, saved: T): AutoSave<T> =>
  isSuperseded(state)
    ? { ...state, saved, sending: undefined }
    : { saved, desired: saved, sending: undefined, notice: { kind: 'saved' } };

const fail = <T>(state: AutoSave<T>, message: string): AutoSave<T> =>
  isSuperseded(state)
    ? { ...state, sending: undefined }
    : { ...state, desired: state.saved, sending: undefined, notice: { kind: 'error', message } };

/** サーバーに届いていない選択がある */
const isPending = <T>(state: AutoSave<T>): boolean =>
  state.sending !== undefined || hasChanges(state.saved, state.desired);

export const AutoSave = { init, change, start, succeed, fail, isPending } as const;
