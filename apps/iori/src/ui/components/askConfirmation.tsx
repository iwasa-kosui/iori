import { createRoot } from 'hono/jsx/dom/client';

import { NAVIGATED_EVENT } from '../router/navigate.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

export type ConfirmRequest = Readonly<{
  title: string;
  description?: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
}>;

let root: ReturnType<typeof createRoot> | undefined;
let pending: ((confirmed: boolean) => void) | undefined;
let sequence = 0;

const mountedRoot = (): ReturnType<typeof createRoot> => {
  if (root === undefined) {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  return root;
};

export const confirmDialog = ({ title, description, confirmLabel, tone }: ConfirmRequest): Promise<boolean> =>
  new Promise((resolve) => {
    pending?.(false);
    const current = mountedRoot();
    const opener = document.activeElement as HTMLElement | null;
    const settle = (confirmed: boolean) => {
      if (pending !== settle) return;
      pending = undefined;
      window.removeEventListener(NAVIGATED_EVENT, dismiss);
      current.render(null);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      resolve(confirmed);
    };
    const dismiss = () => settle(false);
    pending = settle;
    // 画面を移ったら、前の画面の確認は取り消す
    window.addEventListener(NAVIGATED_EVENT, dismiss);
    sequence += 1;
    current.render(
      <ConfirmDialog
        key={sequence}
        title={title}
        confirmLabel={confirmLabel}
        {...(tone === undefined ? {} : { tone })}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      >
        {description}
      </ConfirmDialog>,
    );
  });
