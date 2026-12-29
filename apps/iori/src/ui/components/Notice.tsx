import type { Child } from 'hono/jsx';

type Props = Readonly<{
  tone: 'success' | 'error';
  class?: string;
  children?: Child;
}>;

export const Notice = ({ tone, class: className, children }: Props) => (
  <p
    role={tone === 'error' ? 'alert' : 'status'}
    class={`break-words text-sm ${tone === 'error' ? 'text-danger' : 'text-ink'} ${className ?? ''}`}
  >
    {children}
  </p>
);

export const Loading = () => <p role='status' class='py-8 text-center text-sm text-muted'>読み込み中...</p>;

export const EmptyText = ({ children }: Readonly<{ children?: Child }>) => (
  <p class='py-8 text-center text-sm text-muted'>{children}</p>
);
