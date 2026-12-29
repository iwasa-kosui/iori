import type { PropsWithChildren } from 'hono/jsx';

import { cardClass } from '../styles.ts';

type Props = PropsWithChildren<{
  id: string;
  /** ページの見出しやタブ名で分かる場合は省く */
  title?: string;
}>;

/** 設定の1枚のカード。左右の余白は中の行が持つ */
export const SettingsSection = ({ id, title, children }: Props) => (
  <section id={id} class={`${cardClass} mb-4 py-1.5`}>
    {title !== undefined && <h2 class='px-4 pb-0.5 pt-2.5 text-sm font-bold text-muted md:px-5'>{title}</h2>}
    {children}
  </section>
);
