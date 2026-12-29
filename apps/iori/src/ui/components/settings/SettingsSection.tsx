import type { PropsWithChildren } from 'hono/jsx';

import { cardClass } from '../styles.ts';

type Props = PropsWithChildren<{
  id: string;
  /** ページの見出しやタブ名で分かる場合は省く */
  title?: string;
}>;

export const SettingsSection = ({ id, title, children }: Props) => (
  <section id={id} class={`${cardClass} mb-3 scroll-mt-16 px-5 py-3`}>
    {title !== undefined && <h2 class='py-2 text-lg font-bold text-ink'>{title}</h2>}
    {children}
  </section>
);
