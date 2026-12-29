import { describe, expect, it } from 'vitest';

import { TextDrafts } from './textDrafts.ts';

describe('TextDrafts', () => {
  it('未設定の値と空の入力欄、改行コードだけの違いは、変更にしない', () => {
    expect(TextDrafts.isEmpty(TextDrafts.edit(TextDrafts.empty(), 'bio', null, ''))).toBe(true);
    expect(TextDrafts.isEmpty(TextDrafts.edit(TextDrafts.empty(), 'bio', undefined, ''))).toBe(true);
    expect(TextDrafts.isEmpty(TextDrafts.edit(TextDrafts.empty(), 'bio', '1\r\n2', '1\n2'))).toBe(true);
  });

  it('入力を保存済みの値に戻したら、変更が無くなる', () => {
    const edited = TextDrafts.edit<'name'>(TextDrafts.empty(), 'name', 'a', 'ab');

    expect(TextDrafts.isEmpty(edited)).toBe(false);
    expect(TextDrafts.isEmpty(TextDrafts.edit(edited, 'name', 'a', 'a'))).toBe(true);
  });

  it('保存の間に書き足した内容は、未保存のまま残す', () => {
    const drafts = { name: 'ab', bio: 'x2' } as const;

    expect(TextDrafts.settle(drafts, { name: 'ab', bio: 'x1' })).toEqual({ bio: 'x2' });
  });

  it('送信中に保存前の値へ戻した入力は、保存が終わっても残す', () => {
    const sent = TextDrafts.edit<'name'>(TextDrafts.empty(), 'name', 'a', 'b');
    const reverted = TextDrafts.edit(sent, 'name', 'a', 'a', { name: 'b' });

    expect(TextDrafts.settle(reverted, { name: 'b' })).toEqual({ name: 'a' });
  });

  it('送信していない値と保存済みの値の両方と同じ入力は、変更にしない', () => {
    const sent = TextDrafts.edit<'name'>(TextDrafts.empty(), 'name', 'a', 'b');

    expect(TextDrafts.edit(sent, 'name', 'a', 'a', { name: 'a' })).toEqual({});
  });

  it('送信中の値と違う入力は未保存に数え、失敗して保存済みの値と同じになった入力は数えない', () => {
    const drafts = { name: 'a' } as const;

    expect(TextDrafts.unsaved(drafts, { name: 'a' }, { name: 'b' })).toEqual(drafts);
    expect(TextDrafts.unsaved(drafts, { name: 'a' }, undefined)).toEqual({});
  });
});
