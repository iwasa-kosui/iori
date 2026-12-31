import type { Status } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import type { QuoteView } from '../api/quote.ts';
import { withoutAnchors } from '../api/quote.ts';
import { accountHandle, detailHref } from '../api/status.ts';
import { knownContent } from '../router/knownContent.ts';
import { postContentClass, quoteBoxClass } from './styles.ts';

const QuotedStatus = ({ status }: Readonly<{ status: Status }>) => {
  const avatarUrl = safeUrl(status.account.avatar);
  const displayName = status.account.display_name.trim() === '' ? status.account.username : status.account.display_name;
  const concealmentLabel = status.spoiler_text !== ''
    ? status.spoiler_text
    : status.sensitive
    ? 'センシティブな内容'
    : undefined;
  const images = status.media_attachments.filter((attachment) => attachment.type === 'image');

  return (
    <div class={`${quoteBoxClass} px-3 py-2.5`}>
      <a
        href={detailHref(status)}
        onClickCapture={() => knownContent.rememberStatus(status)}
        class='block rounded-md hover:bg-field'
      >
        <div class='flex items-center gap-2'>
          <span class='w-5 h-5 rounded-full bg-line flex items-center justify-center text-ink text-xs flex-shrink-0'>
            {avatarUrl
              ? <img src={avatarUrl} alt='' class='w-5 h-5 rounded-full object-cover' loading='lazy' />
              : status.account.username.charAt(0).toUpperCase()}
          </span>
          <span class='min-w-0 flex flex-wrap items-baseline gap-x-2'>
            <span class='text-sm font-semibold text-ink truncate'>{displayName}</span>
            <span class='text-xs text-muted truncate'>
              @{accountHandle(status.account)}
            </span>
          </span>
        </div>
        {concealmentLabel === undefined
          ? (
            <div
              class={`mt-1 text-sm line-clamp-4 ${postContentClass}`}
              dangerouslySetInnerHTML={{ __html: withoutAnchors(status.content) }}
            />
          )
          : <p class='mt-1 text-sm text-ink break-words'>{concealmentLabel}</p>}
      </a>
      {concealmentLabel === undefined && images.length > 0 && (
        <div class='mt-2 grid grid-cols-2 gap-1 overflow-hidden rounded-xl'>
          {images.map((image, index) => {
            const imageUrl = safeUrl(image.preview_url ?? image.url);
            const linkUrl = safeUrl(image.url);
            if (!imageUrl || !linkUrl) return null;
            return (
              <a
                key={index}
                href={linkUrl}
                target='_blank'
                rel='noopener noreferrer'
                class='block overflow-hidden'
              >
                <img
                  src={imageUrl}
                  alt={image.description || '投稿の画像'}
                  class='w-full h-24 object-cover hover:opacity-90 transition-opacity'
                  loading='lazy'
                />
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
};

const QuoteLink = ({ url }: Readonly<{ url: string }>) => {
  const href = safeUrl(url);
  if (!href) return null;
  const host = (() => {
    try {
      return new URL(href).hostname;
    } catch {
      return href;
    }
  })();

  return (
    <a
      href={href}
      target='_blank'
      rel='noopener noreferrer'
      class={`${quoteBoxClass} px-3 py-2.5 hover:bg-field`}
    >
      <span class='block text-sm font-medium text-ink'>引用元の投稿を開く</span>
      <span class='block text-xs text-muted truncate'>{host}</span>
    </a>
  );
};

export const QuotedPostCard = ({ quote }: Readonly<{ quote: QuoteView }>) =>
  quote.kind === 'card' ? <QuotedStatus status={quote.status} /> : <QuoteLink url={quote.url} />;
