import type { Child } from 'hono/jsx';

/** プロフィール画面と編集欄で共有する、バナーに円形の画像が重なる見た目 */
export const ProfileImagesFrame = (
  { banner, avatar, aside }: Readonly<{ banner: Child; avatar: Child; aside?: Child }>,
) => (
  <div>
    <div class='relative aspect-[3/1] w-full rounded-lg bg-surface'>{banner}</div>
    <div class='flex items-start gap-3 px-3'>
      <div class='relative -mt-10 h-20 w-20 flex-shrink-0 rounded-full bg-surface ring-4 ring-canvas'>{avatar}</div>
      {aside !== undefined && <div class='min-w-0 flex-1 pt-1'>{aside}</div>}
    </div>
  </div>
);
