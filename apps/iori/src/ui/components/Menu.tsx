import { type Child, type RefObject, useEffect, useRef } from 'hono/jsx';

import { menuPosition } from './menuPosition.ts';

export const menuItemClass =
  'flex h-[42px] w-full items-center gap-3 whitespace-nowrap rounded-[13px] px-3 text-left text-base text-ink touch:h-11 hover:bg-ink/10 focus-visible:bg-ink/10 focus-visible:outline-offset-[-2px]';

const itemsOf = (menu: HTMLElement): readonly HTMLElement[] => [
  ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]'),
];

const nextIndex = (key: string, index: number, length: number): number | undefined => {
  switch (key) {
    case 'ArrowDown':
      return (index + 1) % length;
    case 'ArrowUp':
      return (index - 1 + length) % length;
    case 'Home':
      return 0;
    case 'End':
      return length - 1;
    default:
      return undefined;
  }
};

type Props = Readonly<{
  id?: string;
  label: string;
  /** メニューを開いたボタン。位置の基準にし、閉じたらフォーカスを戻す */
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  children?: Child;
}>;

/** 開いている間だけ描画する。最前面の層に出すので、スクロール枠の中でも切れない */
export const Menu = ({ id, label, anchor, onClose, children }: Props) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const menu = ref.current;
    if (menu === null) return;
    menu.showPopover?.();
    const button = anchor.current;
    if (button !== null) {
      const { top, left } = menuPosition(
        button.getBoundingClientRect(),
        { width: menu.offsetWidth, height: menu.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      menu.style.top = `${top}px`;
      menu.style.left = `${left}px`;
    }
    itemsOf(menu)[0]?.focus({ preventScroll: true });

    const isInside = (target: EventTarget | null) =>
      menu.contains(target as Node) || anchor.current?.contains(target as Node) === true;
    const onPointerDown = (event: Event) => {
      if (!isInside(event.target)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      anchor.current?.focus();
    };
    const onScroll = (event: Event) => {
      if (!isInside(event.target)) onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    const menu = ref.current;
    if (menu === null) return;
    if (event.key === 'Tab') {
      anchor.current?.focus();
      onClose();
      return;
    }
    const items = itemsOf(menu);
    const next = nextIndex(event.key, items.indexOf(event.target as HTMLElement), items.length);
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={ref}
      id={id}
      role='menu'
      aria-label={label}
      popover='manual'
      class='popup popup-menu glass'
      onKeyDown={handleKeyDown}
    >
      {children}
    </div>
  );
};
