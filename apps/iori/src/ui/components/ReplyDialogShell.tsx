import type { Child } from 'hono/jsx';

import { CloseButton } from './CloseButton.tsx';
import { dialogOverlayClass, primaryButtonClass, textButtonClass } from './styles.ts';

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
  children,
}: Props) => (
  <div class={dialogOverlayClass} onClick={onClose}>
    <div
      class='flex h-full w-full flex-col overflow-y-auto rounded-panel border border-line bg-canvas p-4 shadow-overlay md:h-auto md:max-h-full md:max-w-lg md:p-5'
      onClick={(e) => e.stopPropagation()}
    >
      <div class='mb-2 flex items-center justify-between gap-2'>
        <h2 class='min-w-0 truncate text-lg font-bold text-ink'>{title}</h2>
        <CloseButton onClick={onClose} />
      </div>

      {target}

      {children}

      {errorText !== undefined && <p role='alert' class='mt-3 text-sm text-danger'>{errorText}</p>}

      <div class='mt-3 flex flex-wrap items-center justify-end gap-3'>
        {(leadingActions !== undefined || counter !== undefined) && (
          <div class='mr-auto flex flex-wrap items-center gap-2'>
            {leadingActions}
            {counter}
          </div>
        )}
        <button type='button' onClick={onClose} class={textButtonClass} disabled={isSending}>キャンセル</button>
        <button type='button' onClick={onSubmit} class={primaryButtonClass} disabled={!canSubmit}>
          {isSending ? '送信中...' : submitLabel}
        </button>
      </div>
    </div>
  </div>
);
