import type { KnownProfile } from '../router/knownContent.ts';
import { CustomEmojiText } from './CustomEmojiText.tsx';
import { blockClass, PostPlaceholders, ProfilePlaceholder } from './Placeholder.tsx';
import { ProfileHeader } from './ProfileHeader.tsx';

/** 応答を待つ間の場所取り。一覧で分かっている名前とアイコンは先に出す */
export const KnownProfilePlaceholder = (
  { known, withSiteRow = false }: Readonly<{ known: KnownProfile | undefined; withSiteRow?: boolean }>,
) =>
  known === undefined ? <ProfilePlaceholder withSiteRow={withSiteRow} /> : (
    <div data-placeholder>
      {withSiteRow && <div class='mb-2 h-10 touch:h-11' />}
      <ProfileHeader
        bannerUrl={undefined}
        avatarUrl={known.avatarUrl}
        initial={known.name.charAt(0).toUpperCase()}
        name={<CustomEmojiText text={known.name} emojis={known.emojis} />}
        handle={`@${known.handle}`}
        actions={<div class='h-10 touch:h-11' />}
      >
        <div aria-hidden='true' class={`h-3 w-2/3 ${blockClass}`} />
        <div aria-hidden='true' class={`h-3 w-1/2 ${blockClass}`} />
      </ProfileHeader>
      <span role='status' class='sr-only'>読み込み中...</span>
      <div aria-hidden='true'>
        <PostPlaceholders />
      </div>
    </div>
  );
