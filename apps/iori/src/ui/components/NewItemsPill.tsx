import { TOP_BAR_ATTRIBUTE } from '../keyboard/attributes.ts';

type Avatar = Readonly<{ id: string; avatar: string | null }>;

type Props = Readonly<{
  count: number;
  unit: '投稿' | '通知';
  authors: readonly Avatar[];
  onShow: () => void;
}>;

/** 読んでいる位置より上に新着が届いたことを知らせるボタン。押すと先頭までなめらかにスクロールする。 */
export const NewItemsPill = ({ count, unit, authors, onShow }: Props) => {
  const isVisible = count > 0;
  const avatars = authors.flatMap(({ id, avatar }) => avatar === null ? [] : [{ id, avatar }]).slice(0, 3);

  return (
    <div
      class='pointer-events-none fixed inset-x-0 z-30 flex justify-center'
      style={{ top: 'calc(env(safe-area-inset-top) + 12px)' }}
    >
      <button
        type='button'
        {...{ [TOP_BAR_ATTRIBUTE]: isVisible ? '' : undefined }}
        onClick={onShow}
        tabIndex={isVisible ? 0 : -1}
        aria-hidden={!isVisible}
        class='flex h-10 items-center gap-2 rounded-full bg-accent pl-3.5 pr-4 font-semibold text-white touch:h-11 hover:bg-accent-hover'
        style={{
          pointerEvents: isVisible ? 'auto' : 'none',
          opacity: isVisible ? 1 : 0,
          transition: 'opacity 180ms ease',
        }}
      >
        <svg class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' aria-hidden='true'>
          <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2.5' d='M12 19V5m0 0l-6 6m6-6l6 6' />
        </svg>
        {avatars.length > 0 && (
          <span class='flex -space-x-2'>
            {avatars.map(({ id, avatar }) => (
              <img
                key={id}
                src={avatar}
                alt=''
                class='h-5 w-5 rounded-full object-cover'
              />
            ))}
          </span>
        )}
        <span>{count}件の新しい{unit}</span>
      </button>
    </div>
  );
};
