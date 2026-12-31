import { type Child, type PropsWithChildren, useEffect, useState } from 'hono/jsx';

import { replaceScreenUrl } from '../router/screenUrl.ts';
import { CloseButton } from './CloseButton.tsx';
import { Dialog } from './Dialog.tsx';

type Props = PropsWithChildren<{
  id: string;
  actions?: Child;
  contentClass?: string;
  /** モバイルで全画面表示にする（PCではmax-width適用） */
  fullScreen?: boolean;
}>;

const isOpenHash = (id: string): boolean => globalThis.window?.location.hash === `#${id}`;

/** URL の #id で開くダイアログ。閉じている間も中身は残す */
export const Modal = ({
  id,
  children,
  actions,
  contentClass,
  fullScreen = false,
}: PropsWithChildren<Props>) => {
  const [isOpen, setIsOpen] = useState(() => isOpenHash(id));

  useEffect(() => {
    const onHashChange = () => setIsOpen(isOpenHash(id));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [id]);

  const close = () => {
    // '#' への移動はページの先頭までスクロールするので、履歴だけを書き換える
    replaceScreenUrl(window.location.pathname + window.location.search);
    setIsOpen(false);
  };

  return (
    <Dialog
      id={id}
      open={isOpen}
      onClose={close}
      returnFocusSelector={`a[href$="#${id}"]`}
      class={fullScreen
        ? `h-full w-full overflow-y-auto p-3 md:h-auto md:max-w-2xl md:rounded-dialog md:p-5 ${contentClass ?? ''}`
        : `overflow-y-auto rounded-dialog p-5 ${contentClass ?? 'w-[calc(100%-32px)] max-w-md'}`}
    >
      <div class='flex flex-shrink-0 justify-end'>
        <CloseButton onClick={close} />
      </div>
      {children}
      {actions !== undefined && <div class='mt-3 flex justify-end gap-2'>{actions}</div>}
    </Dialog>
  );
};
