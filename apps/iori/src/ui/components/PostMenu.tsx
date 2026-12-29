import { useId, useRef, useState } from 'hono/jsx';

import { MoreIcon } from './ActionIcons.tsx';
import { Menu, menuItemClass } from './Menu.tsx';
import { NavIcon } from './NavIcon.tsx';
import { actionButtonClass } from './styles.ts';
import { showToast } from './toast.ts';

export type PostMenuItem =
  | Readonly<{ key: string; label: string; kind: 'link'; href: string }>
  | Readonly<{
    key: string;
    label: string;
    kind: 'action';
    onSelect: () => void | Promise<void>;
    danger?: boolean;
  }>
  | Readonly<{ key: string; label: string; kind: 'copy'; text: string }>;

type Props = Readonly<{
  items: readonly PostMenuItem[];
  label?: string;
  defaultOpen?: boolean;
}>;

const itemClass = (danger: boolean): string => `${menuItemClass} ${danger ? '!text-danger' : ''}`;

const EXTERNAL = 'M14 5h5v5M19 5l-8 8M11 6H5v13h13v-6';
const BOOKMARK = 'M6 4h12v17l-6-5-6 5z';
const SPEAKER = 'M5 9h4l5-4v14l-5-4H5z';
const MUTE = `${SPEAKER}M18 9l4 6M22 9l-4 6`;

const iconPaths: Readonly<Record<string, string>> = {
  edit: 'M4 20l1-5L16 4l4 4L9 19z',
  'open-original': EXTERNAL,
  'open-bluesky': EXTERNAL,
  bookmark: BOOKMARK,
  unbookmark: BOOKMARK,
  'copy-link': 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  mute: MUTE,
  'mute-thread': MUTE,
  'unmute-thread': `${SPEAKER}M18 9c1.5 2 1.5 4 0 6`,
  block: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM6 6l12 12',
  report: 'M6 21V4h12l-2 4 2 4H6',
  delete: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  publish: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  unpublish: 'M12 4v12M7 11l5 5 5-5M5 20h14',
};

const ItemContent = ({ item }: Readonly<{ item: PostMenuItem }>) => {
  const path = iconPaths[item.key];
  return (
    <>
      {path !== undefined && <NavIcon paths={[path]} class='h-5 w-5' />}
      <span class='truncate'>{item.label}</span>
    </>
  );
};

export const PostMenu = ({ items, label = 'その他の操作', defaultOpen = false }: Props) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const closeAndFocusTrigger = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  if (items.length === 0) return null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      closeAndFocusTrigger();
      showToast('コピーしました');
    } catch {
      showToast('コピーできませんでした', 'error');
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeAndFocusTrigger();
    }
    e.stopPropagation();
  };

  return (
    <div
      class='relative flex flex-shrink-0 items-center'
      onClick={(e: Event) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        type='button'
        aria-label={label}
        aria-haspopup='menu'
        aria-expanded={isOpen ? 'true' : 'false'}
        aria-controls={menuId}
        onClick={() => setIsOpen(!isOpen)}
        class={actionButtonClass('idle')}
      >
        <MoreIcon />
      </button>
      {isOpen && (
        <Menu id={menuId} label={label} anchor={triggerRef} onClose={() => setIsOpen(false)}>
          {items.map((item) =>
            item.kind === 'link'
              ? (
                <a
                  key={item.key}
                  role='menuitem'
                  href={item.href}
                  target='_blank'
                  rel='noopener noreferrer'
                  onClick={closeAndFocusTrigger}
                  class={itemClass(false)}
                >
                  <ItemContent item={item} />
                </a>
              )
              : (
                <button
                  key={item.key}
                  type='button'
                  role='menuitem'
                  onClick={() => {
                    if (item.kind === 'copy') {
                      void copy(item.text);
                      return;
                    }
                    closeAndFocusTrigger();
                    void item.onSelect();
                  }}
                  class={itemClass(item.kind === 'action' && item.danger === true)}
                >
                  <ItemContent item={item} />
                </button>
              )
          )}
        </Menu>
      )}
    </div>
  );
};
