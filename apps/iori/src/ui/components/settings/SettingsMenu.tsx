import { NavIcon } from '../NavIcon.tsx';
import {
  SETTINGS_GROUP_TITLES,
  settingsEntries,
  type SettingsEntry,
  type SettingsFacts,
  type SettingsGroup,
  type SettingsPageId,
  settingsPath,
} from './catalog.ts';
import { SETTINGS_ICONS } from './settingsIcons.ts';

type Props = Readonly<{
  facts: SettingsFacts;
  isAdmin: boolean;
  current: SettingsPageId;
  /** 入口では、本文を並べない幅で選択中の表示を出さない */
  isRoot: boolean;
}>;

const entryClass = (selected: boolean, isRoot: boolean): string =>
  `grid min-h-12 grid-cols-[22px_minmax(0,1fr)] items-center gap-x-3 rounded-xl px-3 py-2.5 leading-[1.4] hover:bg-paper/70 ${
    !selected ? '' : isRoot ? 'md:bg-paper md:font-bold md:shadow-card' : 'bg-paper font-bold shadow-card'
  }`;

const Entries = (
  { labelledBy, entries, current, isRoot }: Readonly<
    { labelledBy: string; entries: readonly SettingsEntry[] } & Pick<Props, 'current' | 'isRoot'>
  >,
) => (
  <ul aria-labelledby={labelledBy} class='space-y-0.5'>
    {entries.map((entry) => (
      <li key={entry.id}>
        <a
          href={settingsPath(entry.id)}
          aria-current={entry.id === current && !isRoot ? 'page' : undefined}
          class={entryClass(entry.id === current, isRoot)}
        >
          <NavIcon paths={SETTINGS_ICONS[entry.id]} class='row-span-2 h-5 w-5 text-muted' />
          <span class={`min-w-0 truncate ${entry.state === undefined ? 'row-span-2' : ''}`}>{entry.title}</span>
          {entry.state !== undefined && (
            <span class='col-start-2 truncate text-sm font-normal text-muted'>{entry.state}</span>
          )}
        </a>
      </li>
    ))}
  </ul>
);

export const SettingsMenu = ({ facts, isAdmin, current, isRoot }: Props) => {
  const groups: readonly SettingsGroup[] = isAdmin ? ['self', 'server'] : ['self'];
  return (
    <nav aria-label='設定' class='space-y-4'>
      {groups.map((group) => (
        <div key={group}>
          <h2 id={`settings-group-${group}`} class='px-3 pb-1 text-sm font-bold text-muted'>
            {SETTINGS_GROUP_TITLES[group]}
          </h2>
          <Entries
            labelledBy={`settings-group-${group}`}
            entries={settingsEntries(group, facts)}
            current={current}
            isRoot={isRoot}
          />
        </div>
      ))}
    </nav>
  );
};
