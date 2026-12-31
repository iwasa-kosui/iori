import { describe, expect, it } from 'vitest';

import { ToggleState } from './toggleState.ts';

describe('ToggleState.unsent', () => {
  const sending = ToggleState.send(ToggleState.start(true));

  it('送信中の値と最後の指定が同じなら、送り残しは無い', () => {
    expect(ToggleState.unsent(sending)).toBeUndefined();
    expect(ToggleState.unsent(ToggleState.accept(sending))).toBeUndefined();
  });

  it('送信中や反映中に指定が変わったら、その値が残る', () => {
    expect(ToggleState.unsent(ToggleState.want(sending, false))).toBe(false);
    expect(ToggleState.unsent(ToggleState.want(ToggleState.accept(sending), false))).toBe(false);
  });
});
