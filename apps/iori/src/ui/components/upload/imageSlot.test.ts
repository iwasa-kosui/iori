import { describe, expect, it } from 'vitest';

import { ImageSlot, isImageSlotChanged, selectedFileOf, shownImageUrl, withImageSlots } from './imageSlot.ts';

const file = new File([new Uint8Array(1)], 'a.png', { type: 'image/png' });
const selected = ImageSlot.select(file, 'blob:a');

describe('ImageSlot', () => {
  it('選んだ画像と削除の予定は未保存の変更で、検査中と検査の失敗は変更にしない', () => {
    expect(isImageSlotChanged(selected)).toBe(true);
    expect(isImageSlotChanged(ImageSlot.remove(true))).toBe(true);
    expect(isImageSlotChanged(ImageSlot.prepare(ImageSlot.empty))).toBe(false);
    expect(isImageSlotChanged(ImageSlot.reject(ImageSlot.empty, '大きすぎます'))).toBe(false);
  });

  it('次に選んだファイルが検査に落ちても、選び済みの画像は残る', () => {
    const rejected = ImageSlot.reject(ImageSlot.prepare(selected), '大きすぎます');

    expect(rejected.intake).toEqual({ kind: 'rejected', problem: '大きすぎます' });
    expect(selectedFileOf(rejected)).toBe(file);
    expect(shownImageUrl(rejected, '/saved')).toBe('blob:a');
  });

  it('画面に出す画像は、選んだ画像、削除の予定なら無し、それ以外は保存済みの画像にする', () => {
    expect(shownImageUrl(selected, '/saved')).toBe('blob:a');
    expect(shownImageUrl(ImageSlot.remove(true), '/saved')).toBeUndefined();
    expect(shownImageUrl(ImageSlot.empty, '/saved')).toBe('/saved');
  });

  it('保存済みの画像が無いときの削除は、選んだ画像の取り消しになる', () => {
    expect(ImageSlot.remove(false)).toEqual(ImageSlot.empty);
  });

  it('保存では、選んだ画像とバナーの削除を FormData に入れる', () => {
    const form = withImageSlots(new FormData(), { avatar: selected, header: ImageSlot.remove(true) });

    expect(form.get('avatar')).toBeInstanceOf(File);
    expect(form.get('header')).toBeNull();
    expect(form.get('remove_header')).toBe('on');
  });
});
