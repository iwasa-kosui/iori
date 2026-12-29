import type { Child } from 'hono/jsx';

import { ProfileImagesFrame } from './ProfileImagesFrame.tsx';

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
  <header class='space-y-3 pb-6'>
    <ProfileImagesFrame
      banner={bannerUrl !== undefined && (
        <a href={bannerUrl} target='_blank' rel='noopener noreferrer' class='block h-full w-full'>
          <img src={bannerUrl} alt='ヘッダー画像' class='h-full w-full rounded-lg object-cover' />
        </a>
      )}
      avatar={
        <div class='flex h-20 w-20 items-center justify-center overflow-hidden rounded-full text-2xl font-bold text-ink'>
          {avatarUrl === undefined ? initial : <img src={avatarUrl} alt='' class='h-20 w-20 object-cover' />}
        </div>
      }
    />
    <div class='min-w-0'>
      <h1 class='break-words text-xl font-bold text-ink'>{name}</h1>
      <p class='truncate text-sm text-muted'>{handle}</p>
      {marks}
    </div>
    {children}
  </header>
);
