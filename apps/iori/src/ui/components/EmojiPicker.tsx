import { type RefObject, useEffect, useRef } from 'hono/jsx';

import { LOCAL_CUSTOM_EMOJIS } from '../../domain/emojiReact/localCustomEmoji.ts';
import { menuPosition } from './menuPosition.ts';

const UNICODE_EMOJI_LIST = ['👍', '❤️', '😂', '🎉', '🔥', '👀', '🤔', '😢', '😱', '🥹', '✨', '👏'] as const;

const EMOJI_LIST: readonly string[] = [
  ...UNICODE_EMOJI_LIST,
  ...LOCAL_CUSTOM_EMOJIS.map((custom) => custom.shortcode),
];

const customEmojiPath = (emoji: string): string | undefined =>
  LOCAL_CUSTOM_EMOJIS.find((custom) => custom.shortcode === emoji)?.path;

type Props = Readonly<{
  isOpen: boolean;
  onClose: () => void;
  onSelect: (emoji: string) => void;
  isLoading?: boolean;
  /** 開いたボタン。位置の基準にする */
  anchor?: RefObject<HTMLElement | null>;
}>;

export const EmojiPicker = ({ isOpen, onClose, onSelect, isLoading, anchor }: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    // 最前面の層に出すので、ダイアログやスクロール枠の中でも切れない
    const picker = containerRef.current;
    const button = anchor?.current;
    if (picker?.matches(':popover-open') === false) picker.showPopover();
    if (picker !== null && button !== null && button !== undefined) {
      const { top, left } = menuPosition(
        button.getBoundingClientRect(),
        { width: picker.offsetWidth, height: picker.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      picker.style.top = `${top}px`;
      picker.style.left = `${left}px`;
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (anchor?.current?.contains(e.target as Node) === true) return;
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleScroll = () => onClose();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        anchor?.current?.focus();
      }
      // Number keys 1-9 for quick selection
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 9 && num <= EMOJI_LIST.length) {
        e.preventDefault();
        onSelect(EMOJI_LIST[num - 1]!);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    // ダイアログの Escape より先に受け取る
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, { capture: true });
    };
  }, [isOpen, onClose, onSelect]);

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      popover='manual'
      role='group'
      aria-label='リアクション'
      class='popup glass w-max rounded-[18px] p-1.5'
      onClick={(e: Event) => e.stopPropagation()}
    >
      {isLoading
        ? (
          <div class='flex items-center justify-center w-48 h-20'>
            <div class='animate-spin rounded-full h-6 w-6 border-b-2 border-ink' />
          </div>
        )
        : (
          <div class='grid grid-cols-6 gap-0.5 md:grid-cols-7'>
            {EMOJI_LIST.map((emoji, index) => {
              const imagePath = customEmojiPath(emoji);
              return (
                <button
                  key={emoji}
                  type='button'
                  onClick={() => onSelect(emoji)}
                  class='w-10 h-10 flex items-center justify-center text-xl hover:bg-ink/10 rounded-xl relative group'
                  title={`${emoji} (${index + 1})`}
                >
                  {imagePath === undefined ? emoji : <img src={imagePath} alt={emoji} class='w-6 h-6 object-contain' />}
                  {index < 9 && (
                    <span class='absolute bottom-0 right-0.5 text-[10px] text-muted opacity-0 group-hover:opacity-100'>
                      {index + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
    </div>
  );
};

export { EMOJI_LIST };
