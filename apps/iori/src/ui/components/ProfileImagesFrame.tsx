import type { Child } from 'hono/jsx';

/** プロフィール画面と編集欄で共有する見た目。角は外側のカードで切り抜く */
export const ProfileImagesFrame = (
  { banner, avatar, aside }: Readonly<{ banner: Child; avatar: Child; aside?: Child }>,
) => (
  <div>
    <div class='relative aspect-[3/1] w-full bg-[rgb(var(--banner))] [&_img]:!rounded-none'>{banner}</div>
    <div class='flex items-start gap-3 px-4 md:px-5'>
      <div class='relative -mt-12 h-24 w-24 flex-shrink-0 rounded-full border-4 border-paper bg-paper'>
        <div class='absolute inset-0 rounded-full bg-line' />
        {avatar}
      </div>
      {aside !== undefined && <div class='min-w-0 flex-1 pt-2'>{aside}</div>}
    </div>
  </div>
);
