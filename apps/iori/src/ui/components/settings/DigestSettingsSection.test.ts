import { describe, expect, it } from 'vitest';

import { createTranslator } from '../../../i18n/translator.ts';
import { DigestSettingsView } from './DigestSettingsSection.tsx';

const baseProps: Parameters<typeof DigestSettingsView>[0] = {
  t: createTranslator('ja'),
  localDeliveryMinute: 30,
  subscription: { enabled: true, deliveryHour: 6, timeZone: null },
  isLoaded: true,
  isTopicFormOpen: false,
  loadFailed: false,
  notice: undefined,
  savedTopicKey: undefined,
  instanceTimeZone: 'Asia/Tokyo',
  timeZones: ['Asia/Tokyo', 'UTC'],
  topics: [],
  topicsLoaded: true,
  topicsLoadFailed: false,
  busyTopicKey: undefined,
  topicErrorText: undefined,
  newTopic: { name: '', description: '' },
  isAddingTopic: false,
  onChange: () => {},
  onToggleTopic: () => {},
  onNewTopicChange: () => {},
  onAddTopic: () => {},
  onTopicFormToggle: () => {},
};

type Node = Readonly<{ tag: unknown; props: Record<string, unknown>; children: unknown }>;

const collectNodes = (node: unknown): readonly Node[] => {
  if (Array.isArray(node)) return node.flatMap(collectNodes);
  if (typeof node !== 'object' || node === null || !('tag' in node)) return [];
  const { tag, props, children } = node as Node;
  if (typeof tag === 'function') return collectNodes(tag({ ...props, children }));
  return [{ tag, props, children }, ...collectNodes(children)];
};

const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (typeof node !== 'object' || node === null || !('children' in node)) return '';
  return textOf((node as Node).children);
};

const nodeById = (view: unknown, id: string): Node => {
  const found = collectNodes(view).find((node) => node.props.id === id);
  if (found === undefined) throw new Error(`id ${id} not found`);
  return found;
};

const subscriptionIds = [
  'settings-digest-enabled',
  'settings-digest-hour',
  'settings-digest-time-zone',
];

describe('DigestSettingsView', () => {
  it('読み込み前は、購読の操作をすべて無効にする', () => {
    const view = DigestSettingsView({ ...baseProps, isLoaded: false });

    expect(subscriptionIds.map((id) => nodeById(view, id).props.disabled)).toEqual([true, true, true]);
  });

  it('読み込み後は、購読の操作を有効にする', () => {
    const view = DigestSettingsView(baseProps);

    expect(subscriptionIds.map((id) => nodeById(view, id).props.disabled)).toEqual([false, false, false]);
  });

  it('受け取らない設定のときは、配信時刻とタイムゾーンを出さない', () => {
    const view = DigestSettingsView({ ...baseProps, subscription: { ...baseProps.subscription, enabled: false } });

    const ids = collectNodes(view).map((node) => node.props.id);
    expect(ids).toContain('settings-digest-enabled');
    expect(ids).not.toContain('settings-digest-hour');
  });

  it('タイムゾーンの先頭の選択肢に、インスタンスのタイムゾーンを表示する', () => {
    const select = nodeById(DigestSettingsView(baseProps), 'settings-digest-time-zone');
    const options = collectNodes(select.children).filter((node) => node.tag === 'option');

    expect(options[0]?.props.value).toBe('');
    expect(textOf(options[0])).toBe('インスタンスの設定に従う（Asia/Tokyo）');
  });

  it.each([
    [0, '6:00'],
    [45, '6:45'],
  ])('配信時刻の選択肢を、タイムゾーンで実際に配信される分（%i 分）で書く', (localDeliveryMinute, expected) => {
    const select = nodeById(DigestSettingsView({ ...baseProps, localDeliveryMinute }), 'settings-digest-hour');
    const options = collectNodes(select.children).filter((node) => node.tag === 'option');

    expect(options).toHaveLength(24);
    expect(textOf(options[6])).toBe(expected);
    expect(options[6]?.props.selected).toBe(true);
  });
});
