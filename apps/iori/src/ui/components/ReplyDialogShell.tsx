import type { Child } from 'hono/jsx';

import { CloseButton } from './CloseButton.tsx';
import { dialogOverlayClass, primaryButtonClass, secondaryButtonClass } from './styles.ts';
import { AttachButton, AttachmentDropZone, AttachmentList } from './upload/AttachmentViews.tsx';
import type { UseAttachmentsReturn } from './upload/useAttachments.ts';

type Props = Readonly<{
  onClose: () => void;
  onSubmit: () => void;
  isSending: boolean;
  canSubmit: boolean;
  title?: string;
  submitLabel?: string;
  target?: Child;
  errorText?: string;
  counter?: Child;
  leadingActions?: Child;
  /** 渡すと、画像の追加、貼り付け、ドラッグ&ドロップを受け付ける */
  media?: UseAttachmentsReturn;
  children: Child;
}>;

export const ReplyDialogShell = ({
  onClose,
  onSubmit,
  isSending,
  canSubmit,
  title = '返信',
  submitLabel = '返信する',
  target,
  errorText,
  counter,
  leadingActions,
  media,
  children,
}: Props) => (
  <div class={dialogOverlayClass} onClick={onClose}>
    <div
      class='flex h-full w-full flex-col overflow-y-auto bg-paper p-4 [--in:var(--field)] [--soft:var(--field)] md:h-auto md:max-h-full md:max-w-lg md:rounded-dialog md:p-5'
      onClick={(e) => e.stopPropagation()}
    >
      <div class='mb-2 flex items-center justify-between gap-2'>
        <h2 class='min-w-0 truncate text-lg font-bold text-ink'>{title}</h2>
        <CloseButton onClick={onClose} />
      </div>

      {target}

      {media === undefined
        ? children
        : (
          <AttachmentDropZone media={media} disabled={isSending}>
            {children}
            <AttachmentList media={media} disabled={isSending} />
          </AttachmentDropZone>
        )}

      {errorText !== undefined && <p role='alert' class='mt-3 text-sm text-danger'>{errorText}</p>}

      {media?.blockReason !== undefined && <p role='status' class='mt-2 text-xs text-muted'>{media.blockReason}</p>}

      <div class='mt-3 flex flex-wrap items-center justify-end gap-3'>
        {(leadingActions !== undefined || counter !== undefined || media !== undefined) && (
          <div class='mr-auto flex flex-wrap items-center gap-2'>
            {media !== undefined && <AttachButton media={media} disabled={isSending} />}
            {leadingActions}
            {counter}
          </div>
        )}
        <button type='button' onClick={onClose} class={secondaryButtonClass} disabled={isSending}>キャンセル</button>
        <button
          type='button'
          onClick={onSubmit}
          class={primaryButtonClass}
          disabled={!canSubmit || media?.blockReason !== undefined}
          title={media?.blockReason}
        >
          {isSending ? '送信中...' : submitLabel}
        </button>
      </div>
    </div>
  </div>
);
