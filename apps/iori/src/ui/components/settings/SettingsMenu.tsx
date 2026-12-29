import { useState } from 'hono/jsx';

import { searchWithTab, tabOfSearch } from '../tabKeys.ts';
import { TabList, TabPanel } from '../Tabs.tsx';
import {
  settingsEntries,
  type SettingsEntry,
  type SettingsFacts,
  type SettingsGroup,
  type SettingsPageId,
  settingsPath,
} from './catalog.ts';

const GROUPS = ['self', 'server'] as const;

type Props = Readonly<{
  facts: SettingsFacts;
  isAdmin: boolean;
  current: SettingsPageId;
  currentGroup: SettingsGroup;
}>;

const Entries = ({ entries, current }: Readonly<{ entries: readonly SettingsEntry[]; current: SettingsPageId }>) => (
  <ul class='space-y-0.5'>
    {entries.map((entry) => (
      <li key={entry.id}>
        <a
          href={settingsPath(entry.id)}
          aria-current={entry.id === current ? 'page' : undefined}
          class={`block min-h-11 rounded-nav px-2.5 py-2 ${
            entry.id === current ? 'md:bg-surface' : ''
          } hover:bg-surface`}
        >
          <span class='block text-[14px] font-medium text-ink'>{entry.title}</span>
          {entry.state !== undefined && <span class='block truncate text-xs text-faint'>{entry.state}</span>}
        </a>
      </li>
    ))}
  </ul>
);

export const SettingsMenu = ({ facts, isAdmin, current, currentGroup }: Props) => {
  // 一覧のタブは開いている画面の分類に合わせ、切り替えた場合は URL の list に残す
  const [search, setSearch] = useState(() => window.location.search);
  const requested = new URLSearchParams(search).get('list');
  const group = requested === null ? currentGroup : tabOfSearch(GROUPS, search, 'list');

  if (!isAdmin) return <Entries entries={settingsEntries('self', facts)} current={current} />;

  const select = (next: SettingsGroup) => {
    const params = searchWithTab(window.location.search, currentGroup, next, 'list');
    window.history.replaceState(null, '', `${window.location.pathname}${params}`);
    setSearch(params);
  };

  return (
    <div>
      <TabList
        idPrefix='settings-list'
        label='設定の分類'
        tabs={[{ id: 'self', label: '自分' }, { id: 'server', label: 'サーバー' }]}
        selected={group}
        onSelect={select}
        hasPanels
        class='mb-2'
      />
      {GROUPS.map((id) => (
        <TabPanel key={id} idPrefix='settings-list' id={id} selected={group}>
          <Entries entries={settingsEntries(id, facts)} current={current} />
        </TabPanel>
      ))}
    </div>
  );
};
