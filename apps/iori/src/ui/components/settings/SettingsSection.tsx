import type { PropsWithChildren } from 'hono/jsx';

type Props = PropsWithChildren<{
  id: string;
  title: string;
}>;

export const SettingsSection = ({ id, title, children }: Props) => (
  <section id={id} class='scroll-mt-16 border-b border-line py-6 md:scroll-mt-6'>
    <h2 class='mb-2 text-lg font-bold text-ink'>{title}</h2>
    {children}
  </section>
);
