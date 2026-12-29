import { useState } from 'hono/jsx';

import { CloseButton } from './CloseButton.tsx';
import { Dialog } from './Dialog.tsx';

export type PostImage = Readonly<{ src: string; href: string; alt: string }>;

const imageLinkClass = 'block h-full w-full overflow-hidden';

const layoutOf = (count: number): Readonly<{ grid: string; cell: string; image: string }> => {
  if (count === 1) {
    return {
      grid: '[container-type:inline-size]',
      cell: '',
      // 読み込むまでは 3:2 の枠。極端な縦長だけを切り詰める
      image: 'block w-full max-h-[125cqw] object-cover [aspect-ratio:auto_3/2]',
    };
  }
  if (count === 2) {
    return { grid: 'grid grid-cols-2 gap-1', cell: 'aspect-square', image: 'h-full w-full object-cover' };
  }
  if (count === 3) {
    return {
      grid: 'grid aspect-[3/2] grid-cols-2 grid-rows-2 gap-1',
      cell: 'min-h-0 first:row-span-2',
      image: 'h-full w-full object-cover',
    };
  }
  return { grid: 'grid grid-cols-2 gap-1', cell: 'aspect-[3/2]', image: 'h-full w-full object-cover' };
};

export const PostImages = ({ images }: Readonly<{ images: readonly PostImage[] }>) => {
  const [shownAlt, setShownAlt] = useState<string | undefined>(undefined);
  if (images.length === 0) return null;
  const layout = layoutOf(images.length);

  return (
    <div class='mt-2.5'>
      <div class={`overflow-hidden rounded-xl ${layout.grid}`}>
        {images.map((image) => (
          <div key={image.src} class={`relative min-w-0 ${layout.cell}`}>
            <a href={image.href} target='_blank' rel='noopener noreferrer' class={imageLinkClass}>
              <img src={image.src} alt={image.alt || '投稿の画像'} class={layout.image} loading='lazy' />
            </a>
            {image.alt !== '' && (
              <button
                type='button'
                aria-label='画像の説明（ALT）を表示'
                onClick={(event: Event) => {
                  event.stopPropagation();
                  setShownAlt(image.alt);
                }}
                class='absolute bottom-0 right-0 flex h-10 min-w-10 items-end justify-end p-2 touch:h-11'
              >
                <span class='rounded-md bg-black/70 px-[7px] py-0.5 text-xs font-bold leading-4 text-white'>ALT</span>
              </button>
            )}
          </div>
        ))}
      </div>
      {shownAlt !== undefined && (
        <Dialog
          label='画像の説明'
          onClose={() => setShownAlt(undefined)}
          class='w-[calc(100%-32px)] max-w-[440px] overflow-y-auto rounded-dialog p-5'
        >
          <div class='flex items-center justify-between gap-2'>
            <h2 class='text-lg font-bold text-ink'>画像の説明</h2>
            <CloseButton onClick={() => setShownAlt(undefined)} />
          </div>
          <p class='whitespace-pre-wrap break-words text-ink'>{shownAlt}</p>
        </Dialog>
      )}
    </div>
  );
};
