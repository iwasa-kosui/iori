import { type Child, useEffect, useRef } from 'hono/jsx';

import { secondaryButtonClass } from './styles.ts';

type Props = Readonly<{
  tone: 'success' | 'error';
  class?: string;
  /** 送信したボタンが消えるときは、失われるフォーカスをこの文へ移す */
  takeFocus?: boolean;
  children?: Child;
}>;

/** 結果を伝える1文 */
export const Notice = ({ tone, class: className, takeFocus = false, children }: Props) => {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (takeFocus && (document.activeElement === null || document.activeElement === document.body)) {
      ref.current?.focus();
    }
  }, []);

  return (
    <p
      ref={ref}
      tabIndex={takeFocus ? -1 : undefined}
      role={tone === 'error' ? 'alert' : 'status'}
      class={`break-words text-[14px] ${tone === 'error' ? 'text-danger' : 'text-ink'} ${className ?? ''}`}
    >
      {children}
    </p>
  );
};

export const Loading = () => <p role='status' class='py-8 text-center text-sm text-muted'>読み込み中...</p>;

export const EmptyText = ({ children }: Readonly<{ children?: Child }>) => (
  <p class='py-8 text-center text-sm text-muted'>{children}</p>
);

export const LoadFailure = ({ message, onRetry }: Readonly<{ message: string | undefined; onRetry: () => void }>) => (
  <div class='space-y-3 py-8 text-center'>
    <Notice tone='error'>{message}</Notice>
    <button type='button' class={secondaryButtonClass} onClick={onRetry}>もう一度読み込む</button>
  </div>
);
