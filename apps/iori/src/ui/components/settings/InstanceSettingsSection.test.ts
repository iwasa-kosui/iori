import { describe, expect, it } from 'vitest';

import { createTranslator } from '../../../i18n/translator.ts';
import { InstanceSettingsView } from './InstanceSettingsSection.tsx';

const baseProps: Parameters<typeof InstanceSettingsView>[0] = {
  t: createTranslator('ja'),
  settings: {
    siteName: 'My Site',
    siteDescription: '説明',
    aboutText: '',
    timeZone: 'UTC',
    locale: 'ja',
    botPersona: '',
  },
  isLoaded: false,
  loadFailed: false,
  isSaving: false,
  errorText: undefined,
  isChanged: false,
  timeZones: ['UTC'],
  showsBotPersona: true,
  onTextChange: () => {},
  onTimeZoneChange: () => {},
  onSave: () => {},
  onReset: () => {},
};

const collectControls = (node: unknown): readonly Record<string, unknown>[] => {
  if (Array.isArray(node)) return node.flatMap(collectControls);
  if (typeof node !== 'object' || node === null || !('tag' in node)) return [];
  const { tag, props, children } = node as { tag: unknown; props: Record<string, unknown>; children: unknown };
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return [props, ...collectControls(children)];
  }
  if (typeof tag === 'function') return collectControls(tag({ ...props, children }));
  return collectControls(children);
};

const idsOf = (view: unknown) => collectControls(view).map((control) => control.id);

describe('InstanceSettingsView', () => {
  it.each([false, true])('読み込みが終わるまでは、入力できない（失敗: %s）', (loadFailed) => {
    const controls = collectControls(InstanceSettingsView({ ...baseProps, loadFailed }));

    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every((control) => control.disabled === true)).toBe(true);
  });

  it('AI が使えないサーバーでは、bot への指示を出さない', () => {
    expect(idsOf(InstanceSettingsView(baseProps))).toContain('settings-instance-bot-persona');
    expect(idsOf(InstanceSettingsView({ ...baseProps, showsBotPersona: false }))).not.toContain(
      'settings-instance-bot-persona',
    );
  });
});
