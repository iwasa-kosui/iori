import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pendingSaves } from './pendingSaves.ts';

describe('終わっていない自動保存を待つ', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const settledWith = async (limitMs: number) => {
    let result: string | undefined;
    void pendingSaves.settle(limitMs).then((settled) => (result = settled));
    await vi.advanceTimersByTimeAsync(0);
    return () => result;
  };

  it('終わらない保存は、上限の時間だけ待つ', async () => {
    let finish: (isSaved: boolean) => void = () => {};
    pendingSaves.track(new Promise((resolve) => (finish = resolve)));
    const result = await settledWith(2000);
    await vi.advanceTimersByTimeAsync(1999);
    expect(result()).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(result()).toBe('timedOut');
    finish(true);
  });

  it('1つでも失敗したら、失敗を返す', async () => {
    pendingSaves.track(Promise.resolve(true));
    pendingSaves.track(Promise.resolve(false));

    expect((await settledWith(2000))()).toBe('failed');
  });

  it('終わった保存は、次に待つときに数えない', async () => {
    pendingSaves.track(Promise.resolve(false));
    await vi.advanceTimersByTimeAsync(0);

    expect((await settledWith(2000))()).toBe('saved');
  });
});
