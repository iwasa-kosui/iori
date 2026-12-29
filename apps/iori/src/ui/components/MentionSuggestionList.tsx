import type { Account } from '../../adaptor/mastodon/entities.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { accountHandle } from '../api/status.ts';
import type { MentionListPosition } from '../hooks/useMentionSuggestions.ts';
import { CustomEmojiText } from './CustomEmojiText.tsx';

type Props = Readonly<{
  id: string;
  accounts: readonly Account[];
  activeIndex: number;
  position: MentionListPosition;
  onSelect: (account: Account) => void;
  onHover: (index: number) => void;
}>;

export const mentionOptionId = (listId: string, index: number): string => `${listId}-option-${index}`;

export const MentionSuggestionList = ({ id, accounts, activeIndex, position, onSelect, onHover }: Props) => (
  <ul
    id={id}
    role='listbox'
    aria-label='メンションの候補'
    // 上に開くときは、一覧の下端をキャレットの行の上に合わせる
    style={{
      top: `${position.offset}px`,
      maxHeight: `${position.maxHeight}px`,
      transform: position.side === 'above' ? 'translateY(-100%)' : 'none',
    }}
    class='fade-in absolute left-2 right-2 z-50 overflow-y-auto rounded-md border border-line bg-canvas py-1 shadow-overlay'
  >
    {accounts.map((account, index) => {
      const avatar = safeAbsoluteUrl(account.avatar);
      const handle = accountHandle(account);
      const displayName = account.display_name.trim() === '' ? account.username : account.display_name;
      const active = index === activeIndex;
      return (
        <li
          key={account.id}
          id={mentionOptionId(id, index)}
          role='option'
          aria-selected={active}
          // textarea のフォーカスを奪わないよう、クリックは mousedown で受けて既定の動作を止める
          onMouseDown={(e: MouseEvent) => {
            e.preventDefault();
            onSelect(account);
          }}
          onMouseEnter={() => onHover(index)}
          class={`flex items-center gap-2 min-h-11 px-3 py-1.5 cursor-pointer ${active ? 'bg-surface' : ''}`}
        >
          <span class='w-7 h-7 rounded-full bg-surface flex items-center justify-center text-ink font-semibold text-xs flex-shrink-0 overflow-hidden'>
            {avatar === undefined
              ? handle.charAt(0).toUpperCase()
              : <img src={avatar} alt='' class='w-7 h-7 rounded-full object-cover' loading='lazy' />}
          </span>
          <span class='min-w-0 flex-1'>
            <span class='block text-sm font-semibold text-ink truncate'>
              <CustomEmojiText text={displayName} emojis={account.emojis} />
            </span>
            <span class='block text-xs text-muted truncate'>@{handle}</span>
          </span>
        </li>
      );
    })}
  </ul>
);
