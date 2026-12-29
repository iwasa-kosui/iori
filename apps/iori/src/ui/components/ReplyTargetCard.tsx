import type { Status } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { withoutAnchors } from '../api/quote.ts';
import { accountHandle } from '../api/status.ts';
import { quoteBoxClass } from './styles.ts';

/**
 * 返信欄の上に出す、返信先の投稿の抜粋。
 * 書いている途中で誤って移動しないよう、リンクにはしない。
 */
export const ReplyTargetCard = ({ status }: Readonly<{ status: Status }>) => {
  const avatarUrl = safeUrl(status.account.avatar);
  const displayName = status.account.display_name.trim() === '' ? status.account.username : status.account.display_name;
  const concealmentLabel = status.spoiler_text !== ''
    ? status.spoiler_text
    : status.sensitive
    ? 'センシティブな内容'
    : undefined;
  const mediaCount = status.media_attachments.length;

  return (
    <div
      aria-label='返信先の投稿'
      class={`mb-3 flex-shrink-0 ${quoteBoxClass} px-3 py-2.5`}
    >
      <div class='flex items-center gap-2 min-w-0'>
        <span class='w-5 h-5 rounded-full bg-line flex items-center justify-center text-ink text-xs flex-shrink-0'>
          {avatarUrl
            ? <img src={avatarUrl} alt='' class='w-5 h-5 rounded-full object-cover' loading='lazy' />
            : status.account.username.charAt(0).toUpperCase()}
        </span>
        <span class='truncate text-sm font-semibold text-ink'>{displayName}</span>
        <span class='truncate text-xs text-muted'>@{accountHandle(status.account)}</span>
      </div>
      {concealmentLabel === undefined
        ? (
          <div
            class='mt-1 line-clamp-4 break-words text-sm text-muted [&_.invisible]:visible [&_p]:mb-1'
            dangerouslySetInnerHTML={{ __html: withoutAnchors(status.content) }}
          />
        )
        : <p class='mt-1 text-sm text-muted break-words'>{concealmentLabel}</p>}
      {mediaCount > 0 && <p class='mt-1 text-xs text-muted'>画像など {mediaCount} 件</p>}
    </div>
  );
};
