import { type Child, useState } from 'hono/jsx';

import { CloseButton } from './CloseButton.tsx';
import { Dialog } from './Dialog.tsx';
import { ConfirmDialog } from './settings/ConfirmDialog.tsx';
import { primaryButtonClass, secondaryButtonClass } from './styles.ts';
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
  /** true の間は、閉じる前に破棄を確認する */
  hasDraft?: boolean;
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
  hasDraft = false,
  children,
}: Props) => {
  const [isConfirming, setIsConfirming] = useState(false);
  const requestClose = () => hasDraft ? setIsConfirming(true) : onClose();

  const content = (
    <>
      <div class='mb-2 flex flex-shrink-0 items-center justify-between gap-2'>
        <h2 class='min-w-0 truncate text-lg font-bold text-ink'>{title}</h2>
        <CloseButton onClick={requestClose} />
      </div>

      {target}

      {media === undefined
        ? children
        : (
          // 添付がある画面では、本文欄を画面の高さまで伸ばさない
          <div class='flex-shrink-0'>
            {children}
            <AttachmentList media={media} disabled={isSending} />
          </div>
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
        <div class='flex gap-2'>
          <button type='button' onClick={requestClose} class={secondaryButtonClass} disabled={isSending}>
            キャンセル
          </button>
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
    </>
  );

  return (
    <Dialog
      label={title}
      canClose={!isSending}
      onClose={requestClose}
      class='h-full w-full overflow-y-auto p-4 md:h-auto md:max-w-lg md:rounded-dialog md:p-5'
    >
      {media === undefined
        ? content
        : (
          <AttachmentDropZone
            media={media}
            disabled={isSending}
            class='-m-4 flex flex-[1_0_auto] flex-col p-4 md:-m-5 md:p-5'
          >
            {content}
          </AttachmentDropZone>
        )}
      {isConfirming && (
        <ConfirmDialog
          title='入力した内容を破棄しますか？'
          confirmLabel='破棄'
          tone='danger'
          onConfirm={() => {
            setIsConfirming(false);
            onClose();
          }}
          onCancel={() => setIsConfirming(false)}
        />
      )}
    </Dialog>
  );
};
