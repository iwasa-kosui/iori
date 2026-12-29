import { describe, expect, it } from 'vitest';

import { attachmentBlockReason, Attachments, planSelection, uploadedMediaOf } from './attachment.ts';
import { attachmentProblem } from './imageRules.ts';

const file = (name: string, type = 'image/png') => new File([new Uint8Array(1)], name, { type });

const added = () => Attachments.add(Attachments.empty, [{ key: 'a', file: file('a.png'), previewUrl: 'blob:a' }], []);

describe('planSelection', () => {
  it('合わないファイルは理由を残し、合うものは追加する', () => {
    const plan = planSelection([file('a.svg', 'image/svg+xml'), file('b.png')], 4, 4, attachmentProblem);

    expect(plan.accepted.map((f) => f.name)).toEqual(['b.png']);
    expect(plan.problems).toEqual([expect.stringContaining('a.svg')]);
  });

  it('上限を超えた枚数は追加せず、枚数を知らせる', () => {
    const plan = planSelection([file('a.png'), file('b.png'), file('c.png')], 1, 4, attachmentProblem);

    expect(plan.accepted).toHaveLength(1);
    expect(plan.problems).toEqual(['画像は4枚までです。2枚は追加しませんでした。']);
  });
});

describe('Attachments', () => {
  it('アップロード中は投稿できず、完了すると送る画像になる', () => {
    expect(attachmentBlockReason(added())).toBeDefined();

    const done = Attachments.succeed(added(), 'a', { id: 'm1', url: '/uploads/m1' });

    expect(attachmentBlockReason(done)).toBeUndefined();
    expect(uploadedMediaOf(done)).toEqual([{ id: 'm1', url: '/uploads/m1', description: '', savedDescription: '' }]);
  });

  it('失敗した画像は理由を持ち、再試行でアップロード中に戻る。説明は保つ', () => {
    const failed = Attachments.fail(Attachments.describe(added(), 'a', '海'), 'a', '通信に失敗しました');

    expect(failed.items[0]).toMatchObject({ kind: 'failed', reason: '通信に失敗しました' });
    expect(attachmentBlockReason(failed)).toContain('再試行');
    expect(Attachments.retry(failed, 'a').items[0]).toMatchObject({ kind: 'uploading', description: '海' });
  });

  it('外した画像には、後から届いた結果を反映しない', () => {
    const removed = Attachments.remove(added(), 'a');

    expect(Attachments.succeed(removed, 'a', { id: 'm1', url: '/u' }).items).toEqual([]);
  });
});
