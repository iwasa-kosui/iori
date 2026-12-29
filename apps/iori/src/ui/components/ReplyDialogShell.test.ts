import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findNode, render, resetHooks } from '../../testing/hookHarness.ts';
import { Dialog } from './Dialog.tsx';
import { ReplyDialogShell } from './ReplyDialogShell.tsx';
import { ConfirmDialog } from './settings/ConfirmDialog.tsx';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../testing/hookHarness.ts')).hookStubs,
}));

const shell = (hasDraft: boolean, onClose: () => void) => {
  const view = render(() =>
    ReplyDialogShell({ onClose, onSubmit: () => {}, isSending: false, canSubmit: true, hasDraft, children: '' })
  );
  return {
    requestClose: findNode(view, (node) => node.tag === Dialog)!.props.onClose as () => void,
    confirm: findNode(view, (node) => node.tag === ConfirmDialog),
  };
};

describe('ReplyDialogShell を閉じる', () => {
  beforeEach(resetHooks);

  it('書きかけが無ければ、そのまま閉じる', () => {
    const onClose = vi.fn();

    shell(false, onClose).requestClose();

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('書きかけがあれば、破棄を確認してから閉じる', () => {
    const onClose = vi.fn();

    shell(true, onClose).requestClose();
    expect(onClose).not.toHaveBeenCalled();

    (shell(true, onClose).confirm!.props.onConfirm as () => void)();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
