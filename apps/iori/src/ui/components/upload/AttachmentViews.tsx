import { type Child, useId, useRef, useState } from 'hono/jsx';

import { ACCEPT_ATTRIBUTE } from './imageRules.ts';
import type { UseAttachmentsReturn } from './useAttachments.ts';

export const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') === true;

export const filesOf = (list: FileList | null | undefined): readonly File[] => list ? Array.from(list) : [];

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
  const accepts = !disabled && media.slotsLeft > 0;
  return (
    <div
      class={`relative ${className}`}
      onDragEnter={(event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragOver={(event: DragEvent) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDragLeave={(event: DragEvent) => {
        const zone = event.currentTarget as HTMLElement;
        if (!zone.contains(event.relatedTarget as Node | null)) setIsDragging(false);
      }}
      onDrop={(event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setIsDragging(false);
        if (accepts) media.addFiles(filesOf(event.dataTransfer?.files));
      }}
      onPaste={(event: ClipboardEvent) => {
        const files = filesOf(event.clipboardData?.files);
        if (files.length === 0 || disabled) return;
        event.preventDefault();
        media.addFiles(files);
      }}
    >
      {children}
      {isDragging && (
        <div class='pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-lg bg-surface/95 text-sm font-medium text-ink outline-dashed outline-2 -outline-offset-4 outline-muted'>
          {accepts ? 'ここに画像をドロップ' : `画像は${media.max}枚までです`}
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
  const label = full ? `画像は${media.max}枚まで追加できます。上限に達しています` : '画像を追加';
  return (
    <>
      <button
        type='button'
        aria-label={label}
        title={label}
        disabled={disabled || full}
        onClick={() => input.current?.click()}
        class='flex h-8 w-8 items-center justify-center rounded-md text-muted touch:h-11 touch:w-11 hover:bg-surface hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'
      >
        <svg aria-hidden='true' class='h-5 w-5' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
          <path
            stroke-linecap='round'
            stroke-linejoin='round'
            stroke-width='1.75'
            d='M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z'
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

export const AttachmentList = (
  { media, disabled = false }: Readonly<{ media: UseAttachmentsReturn; disabled?: boolean }>,
) => {
  const idPrefix = useId();
  if (media.items.length === 0 && media.problems.length === 0) return null;
  return (
    <div class='space-y-2 py-2'>
      {media.items.length > 0 && (
        <ul class='grid grid-cols-2 gap-2 sm:grid-cols-4'>
          {media.items.map((item, index) => {
            const name = `画像${index + 1}`;
            return (
              <li key={item.key} data-attachment={item.kind} class='min-w-0 space-y-1'>
                <div class='relative aspect-square overflow-hidden rounded-lg border border-line bg-surface'>
                  <img src={item.previewUrl} alt={item.description} class='h-full w-full object-cover' />
                  {item.kind === 'uploading' && (
                    <div
                      role='status'
                      class='absolute inset-0 flex items-center justify-center bg-black/55 text-xs text-white'
                    >
                      アップロード中...
                    </div>
                  )}
                  {item.kind === 'failed' && (
                    <div class='absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 p-2 text-center'>
                      <p role='alert' class='text-xs text-white'>アップロードに失敗しました</p>
                      <button
                        type='button'
                        onClick={() => media.retry(item.key)}
                        class='min-h-9 rounded-md bg-white px-3 text-xs font-medium text-black touch:min-h-11'
                      >
                        再試行
                      </button>
                    </div>
                  )}
                  <button
                    type='button'
                    disabled={disabled}
                    onClick={() => media.remove(item.key)}
                    aria-label={`${name}を外す`}
                    title={`${name}を外す`}
                    class='absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white touch:h-11 touch:w-11'
                  >
                    <svg aria-hidden='true' class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                      <path stroke-linecap='round' stroke-width='2' d='M6 18L18 6M6 6l12 12' />
                    </svg>
                  </button>
                  {item.description.trim() !== '' && (
                    <span class='pointer-events-none absolute bottom-1 left-1 rounded bg-black/65 px-1.5 text-[11px] font-bold text-white'>
                      ALT
                    </span>
                  )}
                </div>
                <label for={`${idPrefix}-${item.key}`} class='sr-only'>{name}の説明（ALT）</label>
                <input
                  id={`${idPrefix}-${item.key}`}
                  type='text'
                  value={item.description}
                  maxLength={1500}
                  disabled={disabled}
                  placeholder='説明（ALT）'
                  onInput={(event: Event) => media.describe(item.key, (event.target as HTMLInputElement).value)}
                  onKeyDown={(event: KeyboardEvent) => {
                    if (event.key === 'Enter') event.preventDefault();
                  }}
                  class='min-h-9 w-full min-w-0 rounded-md border border-line bg-canvas px-2 text-[13px] text-ink placeholder-faint touch:min-h-11 focus:border-ink'
                />
              </li>
            );
          })}
        </ul>
      )}
      {media.problems.map((problem) => <p key={problem} role='alert' class='text-xs text-danger'>{problem}</p>)}
    </div>
  );
};
