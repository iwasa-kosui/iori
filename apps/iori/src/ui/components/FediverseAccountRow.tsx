import type { Account } from '../../adaptor/mastodon/entities.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { accountHandle, accountHref } from '../api/status.ts';
import { knownContent } from '../router/knownContent.ts';
import { CustomEmojiText } from './CustomEmojiText.tsx';
import { listRowClass, listRowHoverClass, postAvatarClass } from './styles.ts';

const NOTE_MAX_LENGTH = 120;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: '\'',
  nbsp: ' ',
};

/** プロフィール文の HTML を、一覧に出す短い平文にする。 */
export const accountNoteExcerpt = (note: string): string => {
  const text = note
    .replace(/<br\s*\/?>|<\/p>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name: string) => {
      if (name.startsWith('#x') || name.startsWith('#X')) {
        return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
      }
      if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
      return ENTITIES[name.toLowerCase()] ?? entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...text];
  return chars.length > NOTE_MAX_LENGTH ? `${chars.slice(0, NOTE_MAX_LENGTH).join('')}…` : text;
};

type Props = Readonly<{
  account: Account;
  onSelect?: (account: Account) => void;
  disabled?: boolean;
}>;

const ROW_CLASS = `${listRowClass} ${listRowHoverClass}`;

export const FediverseAccountRow = ({ account, onSelect, disabled }: Props) => {
  const avatar = safeAbsoluteUrl(account.avatar);
  const handle = accountHandle(account);
  const displayName = account.display_name.trim() === '' ? account.username : account.display_name;
  const excerpt = accountNoteExcerpt(account.note);
  const content = (
    <>
      <span class={postAvatarClass}>
        {avatar === undefined
          ? handle.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='h-11 w-11 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex flex-wrap items-baseline gap-x-2'>
          <span class='truncate font-bold text-ink'>
            <CustomEmojiText text={displayName} emojis={account.emojis} />
          </span>
          <span class='text-sm text-muted truncate'>@{handle}</span>
        </span>
        {excerpt !== '' && <span class='block mt-1 text-sm text-ink break-words'>{excerpt}</span>}
      </span>
    </>
  );
  return onSelect === undefined
    ? (
      <a
        href={accountHref(account)}
        onClickCapture={() => knownContent.rememberAccount(account)}
        class={ROW_CLASS}
      >
        {content}
      </a>
    )
    : (
      <button
        type='button'
        onClick={() => onSelect(account)}
        disabled={disabled === true}
        class={`${ROW_CLASS} w-full text-left disabled:opacity-50`}
      >
        {content}
      </button>
    );
};
