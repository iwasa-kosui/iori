import { type Child, useEffect, useRef, useState } from 'hono/jsx';

import { AltDialog } from './AltDialog.tsx';
import type { Attachment } from './attachment.ts';
import { ACCEPT_ATTRIBUTE } from './imageRules.ts';
import type { UseAttachmentsReturn } from './useAttachments.ts';

// 表計算などは文章と一緒にその見た目の画像も載せ、画像のコピーはファイル名や元の URL を文章として載せる
const hasOwnText = (data: DataTransfer, files: readonly File[]): boolean => {
  const names = new Set(files.map((file) => file.name));
  return data.getData('text/plain').split(/[\r\n]+/).map((line) => line.trim())
    .some((line) => line !== '' && !names.has(line) && !/^(https?|file):\/\/\S+$/.test(line));
};

export const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') === true;

export const filesOf = (list: FileList | null | undefined): readonly File[] => list ? Array.from(list) : [];

// 上に重ねた ALT のダイアログで起きた操作は、下の入力欄に届かせない
const isInSameDialog = (event: Event): boolean => {
  const target = event.target as Node;
  const element = target instanceof Element ? target : target.parentElement;
  return element?.closest('dialog') === (event.currentTarget as Element).closest('dialog');
};

/** 入力欄全体を画像の受け付け先にする。ドラッグ中だけ範囲を示し、貼り付けた画像も受け取る */
export const AttachmentDropZone = (
  { media, disabled = false, class: className = '', children }: Readonly<{
    media: UseAttachmentsReturn;
    disabled?: boolean;
    class?: string;
    children?: Child;
  }>,
) => {
  const [isDragging, setIsDragging] = useState(false);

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

  const accept = (event: DragEvent) => {
    if (!hasFiles(event) || !isInSameDialog(event)) return;
    event.preventDefault();
    setIsDragging(true);
  };

  return (
    <div
      class={`relative ${className}`}
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={(event: DragEvent) => {
        const zone = event.currentTarget as HTMLElement;
        if (!zone.contains(event.relatedTarget as Node | null)) setIsDragging(false);
      }}
      onDrop={(event: DragEvent) => {
        if (!hasFiles(event) || !isInSameDialog(event)) return;
        event.preventDefault();
        setIsDragging(false);
        if (!disabled) media.addFiles(filesOf(event.dataTransfer?.files));
      }}
      onPaste={(event: ClipboardEvent) => {
        const files = filesOf(event.clipboardData?.files);
        if (files.length === 0 || hasOwnText(event.clipboardData!, files)) return;
        if (disabled || !isInSameDialog(event)) return;
        event.preventDefault();
        media.addFiles(files);
      }}
    >
      {children}
      {isDragging && !disabled && (
        <div
          data-drop-target
          class='pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-card bg-[rgb(var(--paper)/.94)] font-bold text-ink shadow-[inset_0_0_0_2px_rgb(var(--accent))]'
        >
          {media.slotsLeft > 0 ? '画像をここにドロップ' : `画像は${media.max}枚までです`}
        </div>
      )}
    </div>
  );
};

export const AttachButton = (
  { media, disabled = false }: Readonly<{ media: UseAttachmentsReturn; disabled?: boolean }>,
) => {
  const input = useRef<HTMLInputElement>(null);
  const full = media.slotsLeft === 0;
  const label = full ? `画像を追加（上限の${media.max}枚に達しています）` : '画像を追加';
  return (
    <>
      <button
        type='button'
        aria-label={label}
        title={label}
        disabled={disabled || full}
        onClick={() => input.current?.click()}
        class='grid h-10 w-10 flex-shrink-0 place-items-center rounded-xl text-muted touch:h-11 touch:w-11 enabled:hover:bg-field enabled:hover:text-ink disabled:cursor-default disabled:opacity-40'
      >
        <svg aria-hidden='true' class='h-5 w-5' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
          <path
            stroke-linecap='round'
            stroke-linejoin='round'
            stroke-width='1.7'
            d='M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01'
          />
        </svg>
      </button>
      <input
        ref={input}
        type='file'
        accept={ACCEPT_ATTRIBUTE}
        multiple
        tabIndex={-1}
        aria-hidden='true'
        class='sr-only'
        onChange={(event: Event) => {
          const target = event.target as HTMLInputElement;
          media.addFiles(filesOf(target.files));
          // 同じファイルを続けて選んでも change が起きるようにする
          target.value = '';
        }}
      />
    </>
  );
};

const overlayClass =
  'absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-xs font-bold text-white';

const Thumbnail = (
  { item, name, disabled, onRemove, onRetry, onEditDescription }: Readonly<{
    item: Attachment;
    name: string;
    disabled: boolean;
    onRemove: () => void;
    onRetry: () => void;
    onEditDescription: () => void;
  }>,
) => (
  <li data-attachment={item.kind} class='relative aspect-square min-w-0'>
    <img src={item.previewUrl} alt={item.description} class='h-full w-full rounded-xl bg-field object-cover' />
    {item.kind === 'uploading' && (
      <div role='status' class={`${overlayClass} bg-black/55`}>
        <span class='sr-only'>{name}を</span>アップロード中
      </div>
    )}
    {item.kind === 'failed' && (
      <div class={`${overlayClass} pt-6 ${item.failure === 'rejected' ? 'bg-[#2b2421]' : 'bg-black/70'}`}>
        <p role='alert'>
          <span class='sr-only'>{name}は</span>
          {item.failure === 'rejected' ? '使用できません' : '失敗しました'}
        </p>
        {item.failure === 'unreachable' && (
          <button
            type='button'
            disabled={disabled}
            onClick={onRetry}
            class='h-9 rounded-lg bg-white px-3 text-black touch:h-10'
          >
            再試行
          </button>
        )}
      </div>
    )}
    <button
      type='button'
      disabled={disabled}
      onClick={onRemove}
      aria-label={`${name}を外す`}
      class='absolute right-0 top-0 grid h-10 w-10 place-items-center rounded-full text-white touch:h-11 touch:w-11 disabled:opacity-40'
    >
      <span class='grid h-7 w-7 place-items-center rounded-full bg-black/75'>
        <svg aria-hidden='true' class='h-[15px] w-[15px]' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
          <path stroke-linecap='round' stroke-width='2.4' d='M6 6l12 12M18 6L6 18' />
        </svg>
      </span>
    </button>
    {item.kind !== 'failed' && (
      <button
        type='button'
        disabled={disabled}
        onClick={onEditDescription}
        aria-label={item.description === '' ? `${name}のALTを追加` : `${name}のALTを編集（入力済み）`}
        class='absolute bottom-0 left-0 flex h-10 items-center rounded-lg px-1.5 touch:h-11 disabled:opacity-40'
      >
        <span class='flex h-7 items-center rounded-[7px] bg-black/75 px-2 text-xs font-bold text-white'>
          {item.description === '' ? '＋ ALT' : 'ALT ✓'}
        </span>
      </button>
    )}
  </li>
);

export const AttachmentList = (
  { media, disabled = false }: Readonly<{ media: UseAttachmentsReturn; disabled?: boolean }>,
) => {
  const [editingKey, setEditingKey] = useState<string | undefined>(undefined);
  const editing = media.items.find((item) => item.key === editingKey);
  const rejected = media.items.some((item) => item.kind === 'failed' && item.failure === 'rejected');
  const problem = media.problem ?? (media.slotsLeft === 0 ? `画像は${media.max}枚までです。` : undefined);
  if (media.items.length === 0 && media.problem === undefined) return null;
  return (
    <div class='space-y-2 py-2'>
      {media.items.length > 0 && (
        <ul class='grid grid-cols-2 gap-2 sm:grid-cols-4'>
          {media.items.map((item, index) => (
            <Thumbnail
              key={item.key}
              item={item}
              name={`画像${index + 1}`}
              disabled={disabled}
              onRemove={() => media.remove(item.key)}
              onRetry={() => media.retry(item.key)}
              onEditDescription={() => setEditingKey(item.key)}
            />
          ))}
        </ul>
      )}
      {rejected && <p role='alert' class='text-[13px] text-danger'>壊れているか対応していない画像は使用できません。</p>}
      {problem !== undefined && (
        <p
          role={media.problem === undefined ? 'status' : 'alert'}
          class={`text-[13px] ${media.problem === undefined ? 'text-muted' : 'text-danger'}`}
        >
          {problem}
        </p>
      )}
      {editing !== undefined && (
        <AltDialog
          imageUrl={editing.previewUrl}
          description={editing.description}
          onSave={(description) => media.describe(editing.key, description)}
          onClose={() => setEditingKey(undefined)}
        />
      )}
    </div>
  );
};
