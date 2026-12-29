import { useEffect, useRef, useState } from 'hono/jsx';

import { Menu, menuItemClass } from '../Menu.tsx';
import { ProfileImagesFrame } from '../ProfileImagesFrame.tsx';
import { filesOf, hasFiles } from './AttachmentViews.tsx';
import { shownImageUrl } from './imageSlot.ts';
import type { UseImageSlotReturn } from './useImageSlot.ts';

export type ProfileImage = Readonly<{
  label: string;
  accept: string;
  currentUrl: string | undefined;
  /** 削除の API がある画像だけ true。設定済みならメニューを開く */
  canRemove: boolean;
  control: UseImageSlotReturn;
}>;

type Shape = 'avatar' | 'banner';

const SHAPE_CLASS: Readonly<Record<Shape, string>> = {
  avatar: 'rounded-full',
  banner: 'rounded-t-card',
};

// 画像の明暗によらず読めるように、明暗のテーマで変えない濃い地に白で描く
const CAMERA_CLASS: Readonly<Record<Shape, string>> = {
  avatar: '-bottom-2 -right-2.5 border-[3px] border-paper bg-[#5b463a] hover:bg-[#46352b]',
  banner: 'bottom-3.5 right-3.5 bg-[#2b1d15]/70 hover:bg-[#2b1d15]/85',
};

const ImageTarget = (
  { image, shape, isSaving }: Readonly<{ image: ProfileImage; shape: Shape; isSaving: boolean }>,
) => {
  const { control, label } = image;
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const shown = shownImageUrl(control.slot, image.currentUrl);
  const hasMenu = image.canRemove && shown !== undefined;

  const openPicker = () => input.current?.click();

  const closeMenu = () => {
    setIsMenuOpen(false);
    trigger.current?.focus();
  };

  const pickFirst = (list: FileList | null | undefined) => {
    const [file] = filesOf(list);
    if (file !== undefined) void control.pick(file);
  };

  const accept = (event: DragEvent) => {
    if (isSaving || !hasFiles(event)) return;
    event.preventDefault();
    setIsDragging(true);
  };

  return (
    <div
      data-image-target={shape}
      class='absolute inset-0'
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={(event: DragEvent) => {
        if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) setIsDragging(false);
      }}
      onDrop={(event: DragEvent) => {
        if (isSaving || !hasFiles(event)) return;
        event.preventDefault();
        setIsDragging(false);
        pickFirst(event.dataTransfer?.files);
      }}
    >
      {shown !== undefined && (
        <img
          src={shown}
          alt=''
          // ページ内の画像のドラッグもファイルとして扱われるので止める
          draggable={false}
          class={`h-full w-full object-cover ${shape === 'avatar' ? 'rounded-full' : ''}`}
        />
      )}
      {isDragging && (
        <div
          data-drag-highlight
          class={`pointer-events-none absolute inset-0 shadow-[inset_0_0_0_4px_rgb(var(--accent))] ${
            SHAPE_CLASS[shape]
          }`}
        />
      )}
      {isSaving && control.slot.draft.kind === 'selected' && (
        <div
          role='status'
          class={`absolute inset-0 flex items-center justify-center bg-black/55 text-center text-xs text-white ${
            SHAPE_CLASS[shape]
          }`}
        >
          アップロード中
        </div>
      )}
      <button
        ref={trigger}
        type='button'
        aria-label={`${label}を変更`}
        title={`${label}を変更`}
        aria-haspopup={hasMenu ? 'menu' : undefined}
        aria-expanded={hasMenu ? (isMenuOpen ? 'true' : 'false') : undefined}
        disabled={isSaving}
        onClick={() => hasMenu ? setIsMenuOpen(!isMenuOpen) : openPicker()}
        class={`absolute flex h-11 w-11 items-center justify-center rounded-full text-white disabled:cursor-not-allowed ${
          CAMERA_CLASS[shape]
        }`}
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
          <button
            type='button'
            role='menuitem'
            class={menuItemClass}
            onClick={() => {
              closeMenu();
              openPicker();
            }}
          >
            画像を変更
          </button>
          <button
            type='button'
            role='menuitem'
            class={menuItemClass}
            onClick={() => {
              closeMenu();
              control.remove(image.currentUrl !== undefined);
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
          pickFirst(target.files);
          // 同じファイルを選び直しても change が起きるようにする
          target.value = '';
        }}
      />
    </div>
  );
};

type Props = Readonly<{ avatar: ProfileImage; banner: ProfileImage; isSaving: boolean }>;

export const ProfileImagesEditor = ({ avatar, banner, isSaving }: Props) => {
  // 受け付け先の外に落とすと、ブラウザーがファイルを開いて書きかけが消える
  useEffect(() => {
    const refuse = (event: DragEvent) => {
      if (event.defaultPrevented || !hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'none';
    };
    window.addEventListener('dragover', refuse);
    return () => window.removeEventListener('dragover', refuse);
  }, []);

  return (
    <div>
      <ProfileImagesFrame
        banner={<ImageTarget image={banner} shape='banner' isSaving={isSaving} />}
        avatar={<ImageTarget image={avatar} shape='avatar' isSaving={isSaving} />}
      />
      {[banner, avatar].map(({ label, control }) =>
        control.slot.intake.kind === 'rejected' && (
          <p key={label} role='alert' class='px-4 pt-2.5 text-sm text-danger md:px-5'>{control.slot.intake.problem}</p>
        )
      )}
    </div>
  );
};
