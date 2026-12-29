import { describe, expect, it } from 'vitest';

import { AutoSave } from './autoSave.ts';

const sending = (saved: string, desired: string) => AutoSave.start(AutoSave.change(AutoSave.init(saved), desired));

describe('AutoSave', () => {
  it('値を変えたら送信を始め、成功したら保存済みにする', () => {
    const state = AutoSave.succeed(sending('a', 'b'), 'b');

    expect(state).toMatchObject({ saved: 'b', desired: 'b', sending: undefined, notice: { kind: 'saved' } });
  });

  it('送信中は次の送信を始めない', () => {
    const state = AutoSave.change(sending('a', 'b'), 'c');

    expect(AutoSave.start(state).sending).toEqual({ value: 'b' });
  });

  it('送信中に選び直した値は、古い応答で上書きせず、続けて送る', () => {
    const state = AutoSave.succeed(AutoSave.change(sending('a', 'b'), 'c'), 'b');

    expect(state).toMatchObject({ saved: 'b', desired: 'c', notice: undefined });
    expect(AutoSave.start(state).sending).toEqual({ value: 'c' });
  });

  it('失敗したら元の値に戻し、理由を残す', () => {
    const state = AutoSave.fail(sending('a', 'b'), '保存できませんでした');

    expect(state).toMatchObject({ saved: 'a', desired: 'a', notice: { kind: 'error' } });
    expect(AutoSave.start(state).sending).toBeUndefined();
  });

  it('古い送信が失敗しても、後から選んだ値を送る', () => {
    const state = AutoSave.fail(AutoSave.change(sending('a', 'b'), 'c'), '失敗');

    expect(AutoSave.start(state).sending).toEqual({ value: 'c' });
  });
});
