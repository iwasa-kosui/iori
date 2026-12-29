import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findNode, render, resetHooks } from '../../../testing/hookHarness.ts';
import { AttachmentDropZone } from './AttachmentViews.tsx';
import type { UseAttachmentsReturn } from './useAttachments.ts';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../../testing/hookHarness.ts')).hookStubs,
}));

const image = new File([new Uint8Array(1)], 'cells.png', { type: 'image/png' });

const paste = (text: string) => {
  vi.stubGlobal('Element', class {});
  const addFiles = vi.fn();
  const preventDefault = vi.fn();
  const view = render(() => AttachmentDropZone({ media: { addFiles } as unknown as UseAttachmentsReturn }));
  const zone = findNode(view, (node) => node.tag === 'div')!;
  const inSameDialog = { closest: () => null };
  (zone.props.onPaste as (event: unknown) => void)({
    clipboardData: { files: [image], getData: () => text },
    target: { parentElement: inSameDialog },
    currentTarget: inSameDialog,
    preventDefault,
  });
  return { addFiles, preventDefault };
};

describe('画像の貼り付け', () => {
  beforeEach(resetHooks);

  it('画像だけなら、添付に加える', () => {
    const { addFiles, preventDefault } = paste('');

    expect(addFiles).toHaveBeenCalledWith([image]);
    expect(preventDefault).toHaveBeenCalled();
  });

  it('文章もあるときは、既定の貼り付けに任せる', () => {
    const { addFiles, preventDefault } = paste('売上\t120');

    expect(addFiles).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it.each(['cells.png', 'https://example.com/a.png'])('文章が画像の名前か URL だけ (%s) なら、添付に加える', (text) => {
    expect(paste(text).addFiles).toHaveBeenCalledWith([image]);
  });
});
