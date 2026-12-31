import { useRef, useState } from 'hono/jsx';

import { pendingSaves } from '../../router/pendingSaves.ts';
import { useScreenNavigation } from '../../router/useScreenNavigation.ts';
import { showToast } from '../toast.ts';
import { AutoSave } from './autoSave.ts';
import { notifySettingsChanged } from './settingsChanged.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

export const useAutoSave = <T>(
  initial: T,
  save: (value: T) => Promise<T>,
  errorMessage: (error: unknown) => string,
  onSaved?: (saved: T, sent: T) => void,
) => {
  const [state, setState] = useState<AutoSave<T>>(() => AutoSave.init(initial));
  const ref = useRef(state);
  useUnsavedWarning(AutoSave.isPending(state), { asksInPage: false });
  const { isShown } = useScreenNavigation();

  const apply = (next: AutoSave<T>) => {
    ref.current = next;
    setState(next);
  };

  /** 最後に選んだ値を保存できたら true を返す */
  const flush = async (): Promise<boolean> => {
    const current = ref.current!;
    const started = AutoSave.start(current);
    if (started === current || started.sending === undefined) return true;
    apply(started);
    const sent = started.sending.value;
    let isFailed = false;
    try {
      const saved = await save(sent);
      const next = AutoSave.succeed(ref.current!, saved);
      apply(next);
      onSaved?.(saved, sent);
      if (next.notice?.kind === 'saved') showToast('保存しました');
      notifySettingsChanged();
    } catch (error) {
      const message = errorMessage(error);
      const next = AutoSave.fail(ref.current!, message);
      isFailed = next.notice?.kind === 'error';
      apply(next);
      if (!isShown()) showToast(message, 'error');
    }
    return await flush() && !isFailed;
  };

  const change = (value: T) => {
    apply(AutoSave.change(ref.current!, value));
    pendingSaves.track(flush());
  };

  return {
    value: state.desired,
    saved: state.saved,
    isSaving: state.sending !== undefined,
    sending: state.sending?.value,
    notice: state.notice,
    load: (value: T) => apply(AutoSave.init(value)),
    change,
    /** 描画を待たずに続けて操作しても、直前の選択の上に重ねる */
    update: (next: (desired: T) => T) => change(next(ref.current!.desired)),
  } as const;
};
