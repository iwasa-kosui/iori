import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, resetHooks } from '../../../testing/hookHarness.ts';
import { pendingSaves } from '../../router/pendingSaves.ts';
import { useAutoSave } from './useAutoSave.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../../testing/hookHarness.ts')).hookStubs,
}));
vi.mock('./useUnsavedWarning.ts', () => ({ useUnsavedWarning: vi.fn() }));
vi.mock('../toast.ts', () => ({ showToast: () => {} }));

describe('useAutoSave の離脱の確認', () => {
  beforeEach(() => {
    resetHooks();
    vi.mocked(useUnsavedWarning).mockClear();
  });

  it('送信中と未送信の値がある間だけ、確認を出す', async () => {
    const resolvers: Array<(saved: string) => void> = [];
    const save = () => new Promise<string>((resolve) => resolvers.push(resolve));
    const hook = () => render(() => useAutoSave('public', save, String));
    const warns = () => {
      hook();
      return vi.mocked(useUnsavedWarning).mock.lastCall![0];
    };

    expect(warns()).toBe(false);
    hook().change('unlisted');
    hook().change('private');
    expect(warns()).toBe(true);
    resolvers[0]!('unlisted');
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    expect(warns()).toBe(true);
    resolvers[1]!('private');
    await vi.waitFor(() => expect(warns()).toBe(false));
  });

  it.each<readonly [string, readonly boolean[], string]>([
    ['保存できた', [true], 'saved'],
    ['保存に失敗した', [false], 'failed'],
    ['失敗した後に、最後に選んだ値を保存できた', [false, true], 'saved'],
  ])('読み直す前に待つと、%s ことが分かる', async (_, results, expected) => {
    const rest = [...results];
    const save = async (value: string) => {
      if (rest.shift() === false) throw new Error('failed');
      return value;
    };
    const hook = render(() => useAutoSave('public', save, String));
    results.forEach((_result, index) => hook.change(`value-${index}`));

    expect(await pendingSaves.settle(1000)).toBe(expected);
  });
});
