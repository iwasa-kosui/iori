import type { Child, PropsWithChildren } from 'hono/jsx';

import { textButtonClass } from './styles.ts';

type Props = PropsWithChildren<{
  id: string;
  actions?: Child;
  showCloseButton?: boolean;
  contentClass?: string;
  /** モバイルで全画面表示にする（PCではmax-width適用） */
  fullScreen?: boolean;
}>;

export const Modal = ({
  id,
  children,
  actions,
  showCloseButton = true,
  contentClass,
  fullScreen = false,
}: PropsWithChildren<Props>) => (
  <div class='fade-in hidden target:block' id={id}>
    {/* Backdrop - clicking closes the modal */}
    <a
      href='#'
      class='w-full h-full bg-black/50 fixed inset-0 z-50 cursor-default'
      aria-label='閉じる'
    />
    {/* Modal content - positioned on top of backdrop */}
    <div
      class={fullScreen
        ? 'fixed inset-0 z-50 flex items-center justify-center pointer-events-none md:p-4'
        : 'fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none'}
    >
      <div
        class={fullScreen
          ? `pointer-events-auto relative flex h-full w-full flex-col overflow-y-auto bg-canvas p-3 md:h-auto md:max-h-[90vh] md:max-w-2xl md:rounded-panel md:border md:border-line md:p-5 md:shadow-overlay ${
            contentClass ?? ''
          }`
          : `pointer-events-auto relative max-h-full overflow-y-auto rounded-panel border border-line bg-canvas p-5 shadow-overlay ${
            contentClass ?? 'w-full max-w-md'
          }`}
      >
        {children}
        {(showCloseButton || actions) && (
          <div class='flex mt-3 gap-2 justify-end'>
            {showCloseButton && <a href='#' class={textButtonClass}>閉じる</a>}
            {actions}
          </div>
        )}
      </div>
    </div>
  </div>
);
