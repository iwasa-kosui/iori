import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findNode, render, resetHooks } from '../../testing/hookHarness.ts';
import { Dialog } from './Dialog.tsx';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../testing/hookHarness.ts')).hookStubs,
}));

const cancelFrom = (onClose: () => void, target: 'dialog' | 'fileInput') => {
  const dialog = findNode(render(() => Dialog({ onClose, class: '' })), (node) => node.tag === 'dialog')!;
  const element = {};
  (dialog.props.onCancel as (event: unknown) => void)({
    target: target === 'dialog' ? element : {},
    currentTarget: element,
    preventDefault: () => {},
  });
};

describe('Dialog の cancel', () => {
  beforeEach(resetHooks);

  it('ファイルの選択を取り消しても閉じない', () => {
    const onClose = vi.fn();

    cancelFrom(onClose, 'fileInput');

    expect(onClose).not.toHaveBeenCalled();
  });

  it('ダイアログ自身の cancel では閉じる', () => {
    const onClose = vi.fn();

    cancelFrom(onClose, 'dialog');

    expect(onClose).toHaveBeenCalledOnce();
  });
});
