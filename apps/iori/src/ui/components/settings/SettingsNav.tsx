import { useEffect, useState } from 'hono/jsx';

type Item =
  | Readonly<{ kind: 'group'; label: string }>
  | Readonly<{ kind: 'section'; id: string; title: string }>;

export const SETTINGS_CONTENT_ID = 'settings-content';

const itemsOf = (content: HTMLElement): readonly Item[] =>
  [...content.querySelectorAll<HTMLElement>('section[id], [data-settings-group]')].map((element) => {
    const group = element.dataset.settingsGroup;
    return group === undefined
      ? { kind: 'section', id: element.id, title: element.querySelector('h2')?.textContent ?? '' }
      : { kind: 'group', label: group };
  });

export const SettingsNav = () => {
  const [items, setItems] = useState<readonly Item[]>([]);
  const [currentId, setCurrentId] = useState(() => window.location.hash.slice(1));

  // プラグインなどの節は読み込みの後に現れるので、描画された節から一覧を作る
  useEffect(() => {
    const content = document.getElementById(SETTINGS_CONTENT_ID);
    if (content === null) return;
    const update = () => setItems(itemsOf(content));
    update();
    const observer = new MutationObserver(update);
    observer.observe(content, { childList: true, subtree: true });
    const onHashChange = () => setCurrentId(window.location.hash.slice(1));
    window.addEventListener('hashchange', onHashChange);
    return () => {
      observer.disconnect();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  return (
    <nav
      aria-label='設定の項目'
      class='sticky top-0 z-30 -mx-4 flex gap-1 overflow-x-auto border-b border-line bg-canvas px-4 py-2 md:top-4 md:mx-0 md:flex-col md:gap-0.5 md:self-start md:overflow-visible md:border-0 md:p-0 md:pt-6'
    >
      {items.map((item) =>
        item.kind === 'group'
          ? (
            <p key={item.label} class='flex flex-shrink-0 items-center px-2.5 text-xs text-faint md:pb-1 md:pt-4'>
              {item.label}
            </p>
          )
          : (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={item.id === currentId ? 'location' : undefined}
              class={`flex h-8 flex-shrink-0 items-center whitespace-nowrap rounded-nav px-2.5 text-sm font-medium touch:h-11 ${
                item.id === currentId ? 'bg-surface text-ink' : 'text-muted hover:bg-surface hover:text-ink'
              }`}
            >
              {item.title}
            </a>
          )
      )}
    </nav>
  );
};
