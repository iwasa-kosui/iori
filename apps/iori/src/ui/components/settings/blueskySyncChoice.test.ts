import { describe, expect, it } from 'vitest';

import { BlueskySyncChoice } from './blueskySyncChoice.ts';

describe('BlueskySyncChoice', () => {
  it('選んだだけでも保存でき、反映した後は選んだまま保存を求めない', () => {
    const chosen = BlueskySyncChoice.toggle(true);
    const synced = BlueskySyncChoice.synced(chosen);

    expect(BlueskySyncChoice.needsSave(chosen)).toBe(true);
    expect(synced.kind).toBe('on');
    expect(BlueskySyncChoice.needsSave(synced)).toBe(false);
  });

  it('元に戻すと、まだ反映していない選択だけを外す', () => {
    const synced = BlueskySyncChoice.synced(BlueskySyncChoice.toggle(true));

    expect(BlueskySyncChoice.discard(BlueskySyncChoice.toggle(true)).kind).toBe('off');
    expect(BlueskySyncChoice.discard(synced)).toEqual(synced);
  });
});
