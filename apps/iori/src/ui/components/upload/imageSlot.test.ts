import { describe, expect, it } from 'vitest';

import { ImageSlot, isImageSlotChanged, shownImageUrl, withImageSlots } from './imageSlot.ts';

const file = new File([new Uint8Array(1)], 'a.png', { type: 'image/png' });
const selected = ImageSlot.pick(file, 'blob:a');

describe('ImageSlot', () => {
  it('選んだ画像と削除予定は未保存の変更で、検査の失敗は変更にしない', () => {
    expect(isImageSlotChanged(selected)).toBe(true);
    expect(isImageSlotChanged(ImageSlot.remove())).toBe(true);
    expect(isImageSlotChanged(ImageSlot.reject('大きすぎます'))).toBe(false);
  });

  it('アップロードの失敗は、選んだ画像を残して再試行できる', () => {
    const failed = ImageSlot.fail(ImageSlot.upload(selected), '通信に失敗しました');

    expect(failed).toMatchObject({ kind: 'failed', previewUrl: 'blob:a' });
    expect(ImageSlot.upload(failed).kind).toBe('uploading');
  });

  it('プレビューは、選んだ画像、削除予定なら無し、それ以外は今の画像にする', () => {
    expect(shownImageUrl(selected, '/now')).toBe('blob:a');
    expect(shownImageUrl(ImageSlot.remove(), '/now')).toBeUndefined();
    expect(shownImageUrl(ImageSlot.current, '/now')).toBe('/now');
  });

  it('保存では、選んだ画像とバナーの削除を FormData に入れる', () => {
    const form = withImageSlots(new FormData(), { avatar: selected, header: ImageSlot.remove() });

    expect(form.get('avatar')).toBeInstanceOf(File);
    expect(form.get('header')).toBeNull();
    expect(form.get('remove_header')).toBe('on');
  });
});
