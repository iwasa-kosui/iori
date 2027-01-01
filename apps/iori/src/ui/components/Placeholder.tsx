import { cardClass } from './styles.ts';

// 読み込み中の場所取り。実際の並びに近い大きさにし、動きは付けない
export const blockClass = 'rounded bg-line/60';

const PostPlaceholder = () => (
  <div class={`mb-3 grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 ${cardClass} px-3.5 pb-1.5 pt-3.5 md:px-4 md:pt-4`}>
    <div class='h-11 w-11 rounded-full bg-line/60' />
    <div class='space-y-2 pt-1'>
      <div class={`h-3 w-1/3 ${blockClass}`} />
      <div class={`h-3 w-full ${blockClass}`} />
      <div class={`h-3 w-2/3 ${blockClass}`} />
      <div class='h-11' />
    </div>
  </div>
);

export const PostPlaceholders = () => (
  <>
    <PostPlaceholder />
    <PostPlaceholder />
    <PostPlaceholder />
  </>
);

export const TimelinePlaceholder = ({ withComposer }: Readonly<{ withComposer: boolean }>) => (
  <div role='status' data-placeholder>
    <span class='sr-only'>読み込み中...</span>
    <div aria-hidden='true'>
      {withComposer
        ? (
          <>
            {/* 狭い画面のサイト名の行と投稿欄 */}
            <div class='mb-3 h-10 md:hidden' />
            <div class={`mb-5 h-[120px] ${cardClass}`} />
          </>
        )
        : <div class='mb-4 h-10 touch:h-11' />}
      <PostPlaceholders />
    </div>
  </div>
);

export const ProfilePlaceholder = ({ withSiteRow = false }: Readonly<{ withSiteRow?: boolean }>) => (
  <div role='status' data-placeholder>
    <span class='sr-only'>読み込み中...</span>
    <div aria-hidden='true'>
      {withSiteRow && <div class='mb-2 h-10 touch:h-11' />}
      <div class={`${cardClass} mb-3 overflow-hidden pb-4`}>
        <div class='aspect-[3/1] w-full bg-line/60' />
        <div class='px-4 md:px-5'>
          <div class='-mt-12 h-24 w-24 rounded-full border-4 border-paper bg-line' />
          <div class={`mt-3 h-5 w-1/3 ${blockClass}`} />
          <div class={`mt-2 h-3 w-2/3 ${blockClass}`} />
          <div class={`mt-4 h-3 w-1/2 ${blockClass}`} />
        </div>
      </div>
      <PostPlaceholders />
    </div>
  </div>
);
