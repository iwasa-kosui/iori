import { useEffect } from 'hono/jsx';

import { leaveGuard } from '../../router/leaveGuard.ts';
import { useLeaveGuard } from '../../router/useLeaveGuard.ts';
import type { ConfirmRequest } from '../askConfirmation.tsx';

/** asksInPage が false の変更は、画面内で移っても送信が続くので、文書を離れるときだけ確認する */
export const useUnsavedWarning = (
  hasUnsaved: boolean,
  { asksInPage = true, question }: Readonly<{ asksInPage?: boolean; question?: ConfirmRequest }> = {},
): void => {
  useLeaveGuard(hasUnsaved && asksInPage, question);
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (leaveGuard.isReleased()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);
};
