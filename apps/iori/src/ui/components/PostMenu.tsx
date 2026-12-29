import { useEffect, useId, useRef, useState } from 'hono/jsx';

import { actionButtonClass } from './styles.ts';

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

const NOTICE_DURATION_MS = 2000;

const itemClass = (danger: boolean): string =>
  `flex min-h-11 w-full items-center whitespace-nowrap rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-surface ${
    danger ? 'text-danger' : 'text-ink'
  }`;

export const PostMenu = ({ items, label = 'その他の操作', defaultOpen = false }: Props) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [notice, setNotice] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const closeAndFocusTrigger = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleDocumentKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAndFocusTrigger();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [isOpen]);

  useEffect(() => () => clearTimeout(noticeTimer.current ?? undefined), []);

  if (items.length === 0) return null;

  const showNotice = (message: string) => {
    clearTimeout(noticeTimer.current ?? undefined);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      closeAndFocusTrigger();
      showNotice('コピーしました');
    } catch {
      showNotice('コピーできませんでした');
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
      ref={containerRef}
      class='relative flex min-w-0 flex-[0_1_2.75rem] items-center'
      onClick={(e: Event) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      <p
        role='status'
        class='absolute right-full mr-1 whitespace-nowrap text-xs text-muted'
      >
        {notice ?? ''}
      </p>
      <button
        ref={triggerRef}
        type='button'
        aria-label={label}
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
        <div
          id={menuId}
          class='fade-in absolute right-0 bottom-full z-50 mb-2 w-max max-w-[calc(100vw-2rem)] rounded-md border border-line bg-canvas p-1 shadow-overlay'
        >
          {items.map((item) =>
            item.kind === 'link'
              ? (
                <a
                  key={item.key}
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
        </div>
      )}
    </div>
  );
};
