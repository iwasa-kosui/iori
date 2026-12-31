import { createRoot } from 'hono/jsx/dom/client';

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
      current.render(null);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      resolve(confirmed);
    };
    pending = settle;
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
