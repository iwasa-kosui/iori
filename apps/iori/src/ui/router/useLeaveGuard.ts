import { useEffect } from 'hono/jsx';

import { confirmDialog, type ConfirmRequest } from '../components/askConfirmation.tsx';
import { leaveGuard } from './leaveGuard.ts';

const DISCARD_INPUT: ConfirmRequest = {
  title: '入力した内容を破棄しますか？',
  confirmLabel: '破棄',
  tone: 'danger',
};

/** 有効な間は、ほかの画面へ移る前に確認する。question は、有効にしたときのものを使う */
export const useLeaveGuard = (isActive: boolean, question: ConfirmRequest = DISCARD_INPUT): void => {
  useEffect(() => isActive ? leaveGuard.add(() => confirmDialog(question)) : undefined, [isActive]);
};
