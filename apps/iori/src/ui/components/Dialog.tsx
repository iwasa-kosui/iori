import { type Child, useEffect, useRef } from 'hono/jsx';

import { isFocusLost } from './focusLost.ts';

type Props = Readonly<{
  /** false の間も中身は残る。書きかけを保つダイアログで使う */
  open?: boolean;
  id?: string;
  label?: string;
  labelledBy?: string;
  /** 送信中など、閉じてはいけない間は false */
  canClose?: boolean;
  onClose: () => void;
  /** 開いた時点でフォーカスが失われていたときの、戻し先の候補 */
  returnFocusSelector?: string;
  class: string;
  children?: Child;
}>;

const stopPropagation = (event: Event) => event.stopPropagation();

/** 中にフォーカスを留め、Escape と外側のクリックで閉じ、閉じたら開いた元へフォーカスを戻す */
export const Dialog = (
  { open = true, id, label, labelledBy, canClose = true, onClose, returnFocusSelector, class: panelClass, children }:
    Props,
) => {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || dialog === null) return;
    const focused = document.activeElement as HTMLElement | null;
    // '#…' への移動は、押したリンクからフォーカスを外す
    const opener = isFocusLost() && returnFocusSelector !== undefined
      ? [...document.querySelectorAll<HTMLElement>(returnFocusSelector)].find((element) =>
        element.getClientRects().length > 0
      )
      : focused;
    dialog.showModal();
    dialog.querySelector('textarea')?.focus();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  const requestClose = () => {
    if (canClose) onClose();
  };

  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={label}
      aria-labelledby={labelledBy}
      class='fade-in m-0 h-[100dvh] max-h-none w-screen max-w-none items-center justify-center bg-transparent p-0 text-ink backdrop:bg-[#2b1d15]/40 open:flex md:p-4'
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }}
      onCancel={(event: Event) => {
        // ファイル選択の取り消しも cancel として伝わってくる
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        requestClose();
      }}
      onMouseDown={(event: Event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event: Event) => {
        event.stopPropagation();
        // 入力欄で始めたドラッグを外で離しても閉じない
        if (pressedBackdrop.current && event.target === event.currentTarget) requestClose();
      }}
      onTouchStart={stopPropagation}
      onTouchEnd={stopPropagation}
    >
      <div class={`flex max-h-full min-h-0 flex-col bg-paper [--in:var(--field)] [--soft:var(--field)] ${panelClass}`}>
        {children}
      </div>
    </dialog>
  );
};
