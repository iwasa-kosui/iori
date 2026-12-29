import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, resetHooks } from '../../../testing/hookHarness.ts';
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
});
