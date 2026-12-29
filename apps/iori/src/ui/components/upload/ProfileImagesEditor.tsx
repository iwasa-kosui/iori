import { useRef, useState } from 'hono/jsx';

import { Menu, menuItemClass } from '../Menu.tsx';
import { ProfileImagesFrame } from '../ProfileImagesFrame.tsx';
import { textButtonClass } from '../styles.ts';
import { filesOf, hasFiles } from './AttachmentViews.tsx';
import { type ImageSlot, isImageSlotChanged, shownImageUrl } from './imageSlot.ts';
import type { UseImageSlotReturn } from './useImageSlot.ts';

export type ProfileImage = Readonly<{
  label: string;
  accept: string;
  currentUrl: string | undefined;
  canRemove: boolean;
  control: UseImageSlotReturn;
}>;

// 画像の上に常に重ねる。画像の明暗によらず読めるように、濃い地に白で描く
const ImageTarget = ({ image, shape }: Readonly<{ image: ProfileImage; shape: 'avatar' | 'banner' }>) => {
  const { control, label } = image;
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const shown = shownImageUrl(control.slot, image.currentUrl);
  const rounded = shape === 'avatar' ? 'rounded-full' : 'rounded-lg';
  const hasMenu = image.canRemove && shown !== undefined;

  const openPicker = () => {
    setIsMenuOpen(false);
    input.current?.click();
  };

  return (
    <div
      data-image-target={shape}
      class='absolute inset-0'
      onDragEnter={(event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragOver={(event: DragEvent) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDragLeave={(event: DragEvent) => {
        if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) setIsDragging(false);
      }}
      onDrop={(event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setIsDragging(false);
        const [file] = filesOf(event.dataTransfer?.files);
        if (file !== undefined) void control.pick(file);
      }}
    >
      {shown !== undefined && <img src={shown} alt='' class={`h-full w-full object-cover ${rounded}`} />}
      {isDragging && (
        <div
          class={`pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-surface/95 text-center text-xs font-medium text-ink outline-dashed outline-2 -outline-offset-4 outline-muted ${rounded}`}
        >
          ここにドロップ
        </div>
      )}
      {control.slot.kind === 'uploading' && (
        <div
          role='status'
          class={`absolute inset-0 z-10 flex items-center justify-center bg-black/55 text-center text-xs text-white ${rounded}`}
        >
          アップロード中...
        </div>
      )}
      <button
        ref={trigger}
        type='button'
        aria-label={`${label}を変更`}
        title={`${label}を変更`}
        aria-expanded={hasMenu ? (isMenuOpen ? 'true' : 'false') : undefined}
        disabled={control.slot.kind === 'uploading'}
        onClick={() => hasMenu ? setIsMenuOpen(!isMenuOpen) : openPicker()}
        class='absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/80 disabled:opacity-0'
      >
        <svg
          aria-hidden='true'
          class='h-5 w-5'
          fill='none'
          viewBox='0 0 24 24'
          stroke='currentColor'
          stroke-width='1.75'
        >
          <path
            stroke-linecap='round'
            stroke-linejoin='round'
            d='M3 9a2 2 0 012-2h1.5l1.4-2.1A2 2 0 019.6 4h4.8a2 2 0 011.7.9L17.5 7H19a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V9z'
          />
          <circle cx='12' cy='13' r='3.25' />
        </svg>
      </button>
      {isMenuOpen && (
        <Menu label={label} anchor={trigger} onClose={() => setIsMenuOpen(false)}>
          <button type='button' role='menuitem' class={menuItemClass} onClick={openPicker}>画像を変更</button>
          <button
            type='button'
            role='menuitem'
            class={menuItemClass}
            onClick={() => {
              setIsMenuOpen(false);
              control.remove();
            }}
          >
            画像を削除
          </button>
        </Menu>
      )}
      <input
        ref={input}
        type='file'
        accept={image.accept}
        data-profile-image={shape}
        tabIndex={-1}
        aria-hidden='true'
        class='sr-only'
        onChange={(event: Event) => {
          const target = event.target as HTMLInputElement;
          const [file] = filesOf(target.files);
          target.value = '';
          if (file !== undefined) void control.pick(file);
        }}
      />
    </div>
  );
};

const slotMessage = (slot: ImageSlot): string | undefined => {
  switch (slot.kind) {
    case 'selected':
      return 'は未保存です';
    case 'removal':
      return 'は保存すると削除されます';
    default:
      return undefined;
  }
};

const ImageStatus = ({ image }: Readonly<{ image: ProfileImage }>) => {
  const { slot } = image.control;
  const message = slotMessage(slot);
  return (
    <>
      {slot.kind === 'invalid' && <p role='alert' class='text-xs text-danger'>{slot.problem}</p>}
      {slot.kind === 'failed' && (
        <p role='alert' class='text-xs text-danger'>
          {image.label}を保存できませんでした。もう一度保存してください。{slot.reason}
        </p>
      )}
      {isImageSlotChanged(slot) && slot.kind !== 'uploading' && (
        <p class='flex flex-wrap items-center justify-end gap-x-3 text-xs text-muted'>
          <span>{image.label}{message}</span>
          <button
            type='button'
            class={textButtonClass}
            aria-label={`${image.label}を元に戻す`}
            onClick={image.control.reset}
          >
            元に戻す
          </button>
        </p>
      )}
    </>
  );
};

export const ProfileImagesEditor = ({ avatar, banner }: Readonly<{ avatar: ProfileImage; banner: ProfileImage }>) => (
  <ProfileImagesFrame
    banner={<ImageTarget image={banner} shape='banner' />}
    avatar={<ImageTarget image={avatar} shape='avatar' />}
    aside={
      <div class='text-right'>
        <ImageStatus image={banner} />
        <ImageStatus image={avatar} />
      </div>
    }
  />
);
