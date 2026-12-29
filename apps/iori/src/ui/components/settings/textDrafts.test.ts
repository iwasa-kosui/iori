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
});
