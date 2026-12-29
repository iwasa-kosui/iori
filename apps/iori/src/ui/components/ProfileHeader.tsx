import type { Child } from 'hono/jsx';

import { ProfileBanner } from './ProfileBanner.tsx';

type Props = Readonly<{
  bannerUrl: string | undefined;
  avatarUrl: string | undefined;
  initial: string;
  name: Child;
  handle: string;
  marks?: Child;
  children?: Child;
}>;

export const ProfileHeader = ({ bannerUrl, avatarUrl, initial, name, handle, marks, children }: Props) => (
  <header class='space-y-3 border-b border-line pb-4'>
    {bannerUrl !== undefined && <ProfileBanner url={bannerUrl} />}
    <div class='flex items-center gap-3'>
      <div class='flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface text-2xl font-bold text-ink'>
        {avatarUrl === undefined ? initial : <img src={avatarUrl} alt='' class='h-16 w-16 object-cover' />}
      </div>
      <div class='min-w-0 flex-1'>
        <h1 class='truncate text-xl font-bold text-ink'>{name}</h1>
        <p class='truncate text-sm text-muted'>{handle}</p>
        {marks}
      </div>
    </div>
    {children}
  </header>
);
