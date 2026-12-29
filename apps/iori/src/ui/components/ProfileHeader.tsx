import type { Child } from 'hono/jsx';

import { ProfileImagesFrame } from './ProfileImagesFrame.tsx';
import { cardClass } from './styles.ts';

type Props = Readonly<{
  bannerUrl: string | undefined;
  avatarUrl: string | undefined;
  initial: string;
  name: Child;
  handle: string;
  marks?: Child;
  /** アイコンの右に並べる、フォローなどのボタン */
  actions?: Child;
  children?: Child;
}>;

export const ProfileHeader = (
  { bannerUrl, avatarUrl, initial, name, handle, marks, actions, children }: Props,
) => (
  <header class={`${cardClass} mb-3 overflow-hidden pb-4`}>
    <ProfileImagesFrame
      banner={bannerUrl !== undefined && (
        <a
          href={bannerUrl}
          target='_blank'
          rel='noopener noreferrer'
          aria-label='ヘッダー画像を開く'
          class='block h-full w-full focus-visible:outline-offset-[-4px]'
        >
          <img src={bannerUrl} alt='' class='h-full w-full object-cover' />
        </a>
      )}
      avatar={
        <div class='relative flex h-full w-full items-center justify-center overflow-hidden rounded-full text-2xl font-bold text-ink'>
          {avatarUrl === undefined ? initial : <img src={avatarUrl} alt='' class='h-full w-full object-cover' />}
        </div>
      }
      aside={actions !== undefined && <div class='flex flex-wrap items-center justify-end gap-1.5'>{actions}</div>}
    />
    <div class='mt-2 space-y-3 px-4 md:px-5'>
      <div class='min-w-0'>
        <h1 class='break-words text-xl font-bold text-ink'>{name}</h1>
        <p class='truncate text-sm text-muted'>{handle}</p>
        {marks}
      </div>
      {children}
    </div>
  </header>
);
