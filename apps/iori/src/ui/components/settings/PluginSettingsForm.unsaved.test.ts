import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findNode, hookEffects, render, resetHooks } from '../../../testing/hookHarness.ts';
import { PluginActorSecretsEditor, PluginActorSecretsView } from './PluginCredentials.tsx';
import { PluginSettingsEditor, PluginSettingsFormView } from './PluginSettingsForm.tsx';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../../testing/hookHarness.ts')).hookStubs,
}));
vi.mock('./useUnsavedWarning.ts', () => ({ useUnsavedWarning: vi.fn() }));

const warns = () => vi.mocked(useUnsavedWarning).mock.lastCall![0];

describe('プラグインの設定の離脱の確認', () => {
  beforeEach(() => {
    resetHooks();
    vi.mocked(useUnsavedWarning).mockClear();
  });

  it('設定を変えて保存していない間は、確認を出す', async () => {
    const schema = { properties: { name: { type: 'string' } } };
    const load = () => Promise.resolve({ schema, values: { name: 'a' }, issues: [] });
    let loading: Promise<unknown> = Promise.resolve();
    const editor = () =>
      render(() =>
        PluginSettingsEditor({
          idPrefix: 'p',
          load: () => (loading = load()) as ReturnType<typeof load>,
          save: () => new Promise(() => {}),
          onSaved: () => {},
        })
      );

    editor();
    hookEffects().forEach((effect) => effect());
    await loading;
    const view = findNode(editor(), (node) => node.tag === PluginSettingsFormView)!;
    expect(warns()).toBe(false);

    (view.props.onChange as (values: unknown) => void)({ name: 'b' });
    editor();

    expect(warns()).toBe(true);
  });

  it('秘密値を入力して保存していない間は、確認を出す', () => {
    const editor = () =>
      render(() =>
        PluginActorSecretsEditor({
          idPrefix: 'p',
          load: () => new Promise(() => {}),
          save: () => new Promise(() => {}),
          remove: () => new Promise(() => {}),
        })
      );
    const view = findNode(editor(), (node) => node.tag === PluginActorSecretsView)!;
    expect(warns()).toBe(false);

    (view.props.onDraft as (name: string, value: string) => void)('apiKeyName', 'x');
    editor();

    expect(warns()).toBe(true);
  });
});
