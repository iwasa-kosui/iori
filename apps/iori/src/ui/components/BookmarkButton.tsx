import { ACTION_ATTRIBUTE } from '../keyboard/attributes.ts';
import { BookmarkIcon } from './ActionIcons.tsx';
import { actionButtonClass } from './styles.ts';

type Props = Readonly<{
  bookmarked: boolean;
  onBookmark: (() => void) | undefined;
  onUndoBookmark: (() => void) | undefined;
}>;

/**
 * 投稿のアクション列に置くブックマークのボタン。
 * 押せる操作が無い状態（未ブックマークで onBookmark が無い、など）では何も描かない。
 */
export const BookmarkButton = ({ bookmarked, onBookmark, onUndoBookmark }: Props) => {
  const action = bookmarked ? onUndoBookmark : onBookmark;
  if (action === undefined) return null;
  const label = bookmarked ? 'ブックマークを外す' : 'ブックマーク';
  return (
    <button
      type='button'
      onClick={(event: Event) => {
        event.stopPropagation();
        action();
      }}
      class={actionButtonClass(bookmarked ? 'active' : 'idle')}
      title={label}
      aria-label={label}
      aria-pressed={bookmarked ? 'true' : 'false'}
      {...{ [ACTION_ATTRIBUTE]: 'bookmark' }}
    >
      <BookmarkIcon filled={bookmarked} />
    </button>
  );
};
