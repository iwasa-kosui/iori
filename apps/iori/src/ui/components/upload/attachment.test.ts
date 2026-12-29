import { describe, expect, it } from 'vitest';

import { attachmentBlockReason, Attachments, planSelection, selectionMessage, uploadedMediaOf } from './attachment.ts';
import { attachmentProblem, GIF_MAX_BYTES } from './imageRules.ts';

const file = (name: string, type = 'image/png', bytes = 1) => new File([new Uint8Array(bytes)], name, { type });

const limits = { max: 4, gifMaxBytes: GIF_MAX_BYTES };

const added = () =>
  Attachments.add(
    Attachments.empty,
    [{ key: 'a', file: file('a.png'), previewUrl: 'blob:a' }],
    { kind: 'none' },
  );

describe('planSelection', () => {
  it('合わないファイルは理由を残し、合うものは追加する', () => {
    const plan = planSelection([file('a.svg', 'image/svg+xml'), file('b.png')], 4, attachmentProblem);

    expect(plan.accepted.map((f) => f.name)).toEqual(['b.png']);
    expect(plan.notice).toEqual({ kind: 'rejected', fileName: 'a.svg', problem: 'unsupportedType' });
  });

  it('上限を超えた枚数は追加せず、枚数を知らせる', () => {
    const plan = planSelection([file('a.png'), file('b.png'), file('c.png')], 1, attachmentProblem);

    expect(plan.accepted).toHaveLength(1);
    expect(selectionMessage(plan.notice, limits)).toBe('画像は4枚までのため、2枚は追加していません。');
  });

  it('理由が複数あっても、知らせる文は1つにまとめる', () => {
    const plan = planSelection(
      [file('a.svg', 'image/svg+xml'), file('b.png'), file('c.png')],
      1,
      attachmentProblem,
    );

    expect(plan.notice).toEqual({ kind: 'several' });
    expect(selectionMessage(plan.notice, limits)).toContain('4枚まで');
  });

  it('送り先の上限を超える GIF は追加しない', () => {
    const gif = file('a.gif', 'image/gif', 1_000_001);

    expect(planSelection([gif], 4, attachmentProblem).accepted).toHaveLength(1);
    const plan = planSelection([gif], 4, (f) => attachmentProblem(f, 1_000_000));
    expect(plan.accepted).toEqual([]);
    expect(selectionMessage(plan.notice, { max: 4, gifMaxBytes: 1_000_000 })).toContain('1MBを超えるGIF');
  });
});

describe('Attachments', () => {
  it('アップロード中は投稿できず、完了すると送る画像になる', () => {
    expect(attachmentBlockReason(added())).toBeDefined();

    const done = Attachments.succeed(added(), 'a', { id: 'm1', url: '/uploads/m1' });

    expect(attachmentBlockReason(done)).toBeUndefined();
    expect(uploadedMediaOf(done)).toEqual([{ id: 'm1', url: '/uploads/m1', description: '', savedDescription: '' }]);
  });

  it('失敗した画像は再試行でアップロード中に戻る。説明は保つ', () => {
    const failed = Attachments.fail(Attachments.describe(added(), 'a', ' 海 '), 'a', 'unreachable');

    expect(attachmentBlockReason(failed)).toContain('再試行');
    expect(Attachments.retry(failed, 'a').items[0]).toMatchObject({ kind: 'uploading', description: '海' });
  });

  it('サーバーが受け付けなかった画像には、再試行を求めない', () => {
    const failed = Attachments.fail(added(), 'a', 'rejected');

    expect(attachmentBlockReason(failed)).not.toContain('再試行');
  });

  it('外した画像には、後から届いた結果を反映しない', () => {
    const removed = Attachments.remove(added(), 'a');

    expect(Attachments.succeed(removed, 'a', { id: 'm1', url: '/u' }).items).toEqual([]);
  });

  it('Object URL は、画像を外したときだけ解放の対象になる', () => {
    const uploaded = Attachments.succeed(added(), 'a', { id: 'm1', url: '/u' });

    expect(Attachments.releasedPreviewUrls(added(), uploaded)).toEqual([]);
    expect(Attachments.releasedPreviewUrls(uploaded, Attachments.remove(uploaded, 'a'))).toEqual(['blob:a']);
  });
});
