import type { Child } from 'hono/jsx';

import { NavIcon } from './NavIcon.tsx';

type Props = Readonly<{
  title: Child;
  back?: Readonly<{ href: string; label: string }>;
  children?: Child;
}>;

export const PageHeader = ({ title, back, children }: Props) => (
  <header class='mb-4 flex min-h-10 items-center gap-2'>
    {back !== undefined && (
      <a
        href={back.href}
        aria-label={back.label}
        title={back.label}
        class='-ml-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[14px] text-ink hover:bg-paper/70'
      >
        <NavIcon paths={['M15 5l-7 7 7 7']} class='h-5 w-5' />
      </a>
    )}
    <h1 class='min-w-0 flex-1 truncate text-xl font-bold text-ink'>{title}</h1>
    {children}
  </header>
);
