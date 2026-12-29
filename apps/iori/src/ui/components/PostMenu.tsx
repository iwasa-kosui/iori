import { useId, useRef, useState } from 'hono/jsx';

import { Menu, menuItemClass } from './Menu.tsx';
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
      class='relative flex min-w-0 flex-[0_1_2.75rem] items-center'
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
        <svg
          xmlns='http://www.w3.org/2000/svg'
          class='h-5 w-5'
          fill='none'
          viewBox='0 0 24 24'
          stroke='currentColor'
          stroke-width='2'
        >
          <path
            stroke-linecap='round'
            stroke-linejoin='round'
            d='M6.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM12.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0zM18.75 12a.75.75 0 11-1.5 0 .75.75 0 011.5 0z'
          />
        </svg>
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
                  <span class='truncate'>{item.label}</span>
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
                  <span class='truncate'>{item.label}</span>
                </button>
              )
          )}
        </Menu>
      )}
    </div>
  );
};
