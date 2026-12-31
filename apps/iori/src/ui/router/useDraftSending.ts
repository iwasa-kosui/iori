import { useLayoutEffect, useRef, useState } from 'hono/jsx';

import { draftSending, type SentDraft } from './draftSending.ts';

/** onSent は、送信中に離れて戻った画面でも呼ぶ。下書きを初期値に戻す */
export const useDraftSending = <T>(name: string, onSent: (value: T) => void) => {
  const [isSending, setIsSending] = useState(() => draftSending.isSending(name));
  const latestOnSent = useRef(onSent);
  latestOnSent.current = onSent;

  useLayoutEffect(
    () =>
      draftSending.watch({
        name,
        onChange: setIsSending,
        onSent: ({ value }) => latestOnSent.current?.(value as T),
      }),
    [name],
  );

  return {
    isSending,
    start: () => draftSending.start(name),
    finish: (sent: SentDraft<T> | undefined) => draftSending.finish(name, sent),
  } as const;
};
