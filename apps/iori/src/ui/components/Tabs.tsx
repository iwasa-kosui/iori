import { type Child, useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { pushScreenUrl } from '../router/screenUrl.ts';
import { nextTabByKey, searchWithTab, tabOfSearch } from './tabKeys.ts';

export type Tab<T extends string> = Readonly<{
  id: T;
  label: Child;
  count?: number | undefined;
}>;

const tabId = (idPrefix: string, id: string): string => `${idPrefix}-tab-${id}`;
const panelId = (idPrefix: string, id: string): string => `${idPrefix}-panel-${id}`;

const tabClass = (selected: boolean, inCard: boolean): string =>
  `flex h-10 flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 font-semibold touch:h-11 focus-visible:outline-offset-[-3px] ${
    !selected ? 'text-muted hover:text-ink' : inCard ? 'bg-field text-ink' : 'bg-paper text-ink shadow-card'
  }`;

type ListProps<T extends string> = Readonly<{
  idPrefix: string;
  label: string;
  tabs: ReadonlyArray<Tab<T>>;
  selected: T;
  onSelect: (id: T) => void;
  /** カードの中に置くときは、選択中の色を field にする */
  inCard?: boolean;
  /** TabPanel を使うときだけ付ける。無い id を aria-controls が指さないようにする */
  hasPanels?: boolean;
  class?: string;
}>;

export const TabList = <T extends string>(
  { idPrefix, label, tabs, selected, onSelect, inCard = false, hasPanels = false, class: className = 'mb-4' }:
    ListProps<
      T
    >,
) => {
  const listRef = useRef<HTMLDivElement>(null);
  const tabCount = tabs.length;

  // scrollIntoView はページも縦に動かすので、一覧の横位置だけを合わせる
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !tab) return;
    const start = tab.offsetLeft - list.offsetLeft;
    const end = start + tab.offsetWidth;
    if (start < list.scrollLeft) list.scrollLeft = start;
    else if (end > list.scrollLeft + list.clientWidth) list.scrollLeft = end - list.clientWidth;
  }, [selected, tabCount]);

  return (
    <div
      ref={listRef}
      role='tablist'
      aria-label={label}
      class={`flex max-w-full flex-shrink-0 gap-1 overflow-x-auto [scrollbar-width:none] ${className}`}
      onKeyDown={(event: KeyboardEvent) => {
        const next = nextTabByKey(tabs.map((tab) => tab.id), selected, event.key);
        if (next === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        (event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[id="${tabId(idPrefix, next)}"]`)?.focus();
        onSelect(next);
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type='button'
          role='tab'
          id={tabId(idPrefix, tab.id)}
          aria-controls={hasPanels ? panelId(idPrefix, tab.id) : undefined}
          aria-selected={tab.id === selected ? 'true' : 'false'}
          // 選択中のタブが一覧に無いときも、Tab キーで一覧に入れるようにする
          tabIndex={tab.id === selected || (tab === tabs[0] && !tabs.some(({ id }) => id === selected)) ? 0 : -1}
          onClick={() => onSelect(tab.id)}
          class={tabClass(tab.id === selected, inCard)}
        >
          {tab.label}
          {tab.count !== undefined && tab.count > 0 && <span class='nav-count'>{tab.count}</span>}
        </button>
      ))}
    </div>
  );
};

/** タブが無いときと同じ要素を使い回して、中の入力を保つ場合の属性 */
export const tabPanelProps = <T extends string>(idPrefix: string, id: T, selected: T) => ({
  role: 'tabpanel',
  id: panelId(idPrefix, id),
  'aria-labelledby': tabId(idPrefix, id),
  hidden: id !== selected,
});

export const TabPanel = <T extends string>(
  { idPrefix, id, selected, class: className, children }: Readonly<{
    idPrefix: string;
    id: T;
    selected: T;
    class?: string;
    children?: Child;
  }>,
) => (
  <div
    role='tabpanel'
    id={panelId(idPrefix, id)}
    aria-labelledby={tabId(idPrefix, id)}
    hidden={id !== selected}
    class={className}
  >
    {children}
  </div>
);

export const useTabParam = <T extends string>(
  ids: readonly [T, ...T[]],
  param = 'tab',
): readonly [T, (id: T) => void] => {
  const [search, setSearch] = useState(() => window.location.search);

  useEffect(() => {
    const onPopState = () => setSearch(window.location.search);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const select = useCallback((id: T) => {
    const next = searchWithTab(window.location.search, ids[0], id, param);
    if (next === window.location.search) return;
    pushScreenUrl(`${window.location.pathname}${next}`);
    setSearch(next);
  }, [ids.join(), param]);

  return [tabOfSearch(ids, search, param), select] as const;
};
