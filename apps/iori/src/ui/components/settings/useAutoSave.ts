import { useRef, useState } from 'hono/jsx';

import { showToast } from '../toast.ts';
import { AutoSave } from './autoSave.ts';
import { notifySettingsChanged } from './settingsChanged.ts';

export const useAutoSave = <T>(
  initial: T,
  save: (value: T) => Promise<T>,
  errorMessage: (error: unknown) => string,
) => {
  const [state, setState] = useState<AutoSave<T>>(() => AutoSave.init(initial));
  const ref = useRef(state);

  const apply = (next: AutoSave<T>) => {
    ref.current = next;
    setState(next);
  };

  const flush = async (): Promise<void> => {
    const current = ref.current!;
    const started = AutoSave.start(current);
    if (started === current || started.sending === undefined) return;
    apply(started);
    try {
      const saved = await save(started.sending.value);
      const next = AutoSave.succeed(ref.current!, saved);
      apply(next);
      if (next.notice?.kind === 'saved') showToast('保存しました');
      notifySettingsChanged();
    } catch (error) {
      apply(AutoSave.fail(ref.current!, errorMessage(error)));
    }
    await flush();
  };

  return {
    value: state.desired,
    saved: state.saved,
    notice: state.notice,
    load: (value: T) => apply(AutoSave.init(value)),
    change: (value: T) => {
      apply(AutoSave.change(ref.current!, value));
      void flush();
    },
  } as const;
};
