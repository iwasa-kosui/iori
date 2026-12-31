import { useEffect } from 'hono/jsx';

import { confirmDialog } from '../components/askConfirmation.tsx';
import { leaveGuard } from './leaveGuard.ts';

const ask = (): Promise<boolean> =>
  confirmDialog({ title: '入力した内容を破棄しますか？', confirmLabel: '破棄', tone: 'danger' });

/** 有効な間は、ほかの画面へ移る前に、入力した内容を破棄してよいかを確認する */
export const useLeaveGuard = (isActive: boolean): void => {
  useEffect(() => isActive ? leaveGuard.add(ask) : undefined, [isActive]);
};
