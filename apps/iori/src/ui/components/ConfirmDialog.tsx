import { type Child, useEffect, useRef } from 'hono/jsx';

import { dangerButtonClass, primaryButtonClass, secondaryButtonClass } from './styles.ts';

type Props = Readonly<{
  title: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
  children?: Child;
}>;

// 開くボタンの二度押しで、そのまま確定させない
const ARM_DELAY_MS = 500;

export const ConfirmDialog = ({ title, confirmLabel, tone = 'primary', onConfirm, onCancel, children }: Props) => {
  const ref = useRef<HTMLDialogElement>(null);
  const openedAt = useRef(0);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    openedAt.current = performance.now();
    ref.current?.showModal();
    cancelRef.current?.focus();
  }, []);

  // close() を呼んでから外すと、開く前の要素にフォーカスが戻る
  const finish = (next: () => void) => {
    ref.current?.close();
    next();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby='confirm-dialog-title'
      class='m-auto w-[min(440px,calc(100vw-32px))] rounded-dialog bg-paper p-5 text-ink [--soft:var(--field)] backdrop:bg-[#2b1d15]/40'
      // ブラウザーの閉じる要求に任せると、下に重ねたダイアログまで閉じることがある
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        finish(onCancel);
      }}
      onCancel={(event: Event) => {
        event.preventDefault();
        finish(onCancel);
      }}
    >
      <h2 id='confirm-dialog-title' class='text-lg font-bold'>{title}</h2>
      {children !== undefined && <p class='pt-2 text-sm text-muted'>{children}</p>}
      <div class='flex flex-wrap justify-end gap-2 pt-4'>
        <button ref={cancelRef} type='button' class={secondaryButtonClass} onClick={() => finish(onCancel)}>
          キャンセル
        </button>
        <button
          type='button'
          class={tone === 'danger' ? dangerButtonClass : primaryButtonClass}
          onClick={() => {
            if (performance.now() - openedAt.current! >= ARM_DELAY_MS) finish(onConfirm);
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
};
