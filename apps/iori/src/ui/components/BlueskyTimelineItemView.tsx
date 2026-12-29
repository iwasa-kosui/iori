import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import type { BlueskyTimelineEmbed } from '../../domain/blueskyTimeline/blueskyTimelineItem.ts';
import { Instant } from '../../domain/instant/instant.ts';
import {
  blueskyPostUrl,
  blueskyPostUrlOfUri,
  blueskyProfilePathOf,
  ioriBlueskyPostPath,
} from '../../helper/blueskyUrl.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { HeartIcon, RepostIcon } from './ActionIcons.tsx';
import { segmentBlueskyText } from './blueskyRichText.ts';
import { BlueskyVideoPlayer } from './BlueskyVideoPlayer.tsx';
import { BookmarkButton } from './BookmarkButton.tsx';
import { PostMenu, type PostMenuItem } from './PostMenu.tsx';
import { QuoteIcon } from './QuoteIcon.tsx';
import {
  actionButtonClass,
  actionRowClass,
  postAvatarClass,
  postContextClass,
  postHeaderClass,
  postTimeClass,
  timelinePostClass,
} from './styles.ts';

type Props = Readonly<{
  item: IoriBlueskyTimelineItemBody;
  dataIndex?: number;
  isSelected?: boolean;
  onReply?: (item: IoriBlueskyTimelineItemBody) => void;
  onQuote?: (item: IoriBlueskyTimelineItemBody) => void;
  onLike?: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoLike?: (item: IoriBlueskyTimelineItemBody) => void;
  isLikePending?: boolean;
  onRepost?: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoRepost?: (item: IoriBlueskyTimelineItemBody) => void;
  isRepostPending?: boolean;
  onBookmark?: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoBookmark?: (item: IoriBlueskyTimelineItemBody) => void;
  onMuteThread?: (item: IoriBlueskyTimelineItemBody) => void;
  onUnmuteThread?: (item: IoriBlueskyTimelineItemBody) => void;
  onMuteAuthor?: (item: IoriBlueskyTimelineItemBody) => void;
  onBlockAuthor?: (item: IoriBlueskyTimelineItemBody) => void;
  onReportPost?: (item: IoriBlueskyTimelineItemBody) => void;
  onDeletePost?: (item: IoriBlueskyTimelineItemBody) => void;
}>;
type MediaEmbed = Extract<BlueskyTimelineEmbed, { type: 'images' | 'external' | 'video' }>;
type QuoteEmbed = Extract<BlueskyTimelineEmbed, { type: 'record' }>;
type QuoteUnavailableEmbed = Extract<BlueskyTimelineEmbed, { type: 'recordUnavailable' }>;

const quoteCardClass = 'block rounded-lg border border-line';
const quoteUnavailableMessages: Record<QuoteUnavailableEmbed['reason'], string> = {
  notFound: '引用された投稿は削除されています',
  blocked: 'ブロックにより引用された投稿を表示できません',
  detached: '引用元の投稿者が引用を外しました',
};

const linkClass = 'text-accent hover:underline break-all';
const mutedClass = 'text-muted';

export const BlueskyText = (
  { text, facets }: Readonly<{ text: string; facets: IoriBlueskyTimelineItemBody['facets'] }>,
) => (
  <p class='whitespace-pre-wrap break-words text-ink'>
    {segmentBlueskyText(text, facets).map((segment) =>
      segment.href === undefined
        ? <span>{segment.text}</span>
        : segment.href.startsWith('/')
        ? <a href={segment.href} class={linkClass}>{segment.text}</a>
        : <a href={segment.href} target='_blank' rel='noopener noreferrer' class={linkClass}>{segment.text}</a>
    )}
  </p>
);

const BlueskyMedia = ({ media, bskyHref }: Readonly<{ media: MediaEmbed; bskyHref: string | undefined }>) => {
  switch (media.type) {
    case 'images':
      return (
        <div class={`grid gap-2 ${media.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {media.images.map((image) => {
            const thumb = safeAbsoluteUrl(image.thumb);
            const fullsize = safeAbsoluteUrl(image.fullsize);
            return thumb === undefined
              ? null
              : (
                <a
                  href={fullsize ?? thumb}
                  target='_blank'
                  rel='noopener noreferrer'
                  class='block overflow-hidden rounded-lg border border-line'
                >
                  <img src={thumb} alt={image.alt} class='w-full max-h-96 object-cover' loading='lazy' />
                </a>
              );
          })}
        </div>
      );
    case 'external': {
      const uri = safeAbsoluteUrl(media.uri);
      if (uri === undefined) return null;
      const thumb = safeAbsoluteUrl(media.thumb);
      return (
        <a
          href={uri}
          target='_blank'
          rel='noopener noreferrer'
          class='block overflow-hidden rounded-lg border border-line hover:bg-surface'
        >
          {thumb !== undefined && <img src={thumb} alt='' class='w-full max-h-64 object-cover' loading='lazy' />}
          <div class='p-3'>
            <h4 class='text-sm font-medium text-ink line-clamp-2'>{media.title || uri}</h4>
            {media.description && <p class={`text-xs ${mutedClass} line-clamp-2 mt-1`}>{media.description}</p>}
          </div>
        </a>
      );
    }
    case 'video':
      return (
        <BlueskyVideoPlayer
          thumbnail={media.thumbnail}
          playlist={media.playlist}
          aspectRatio={media.aspectRatio}
          alt={media.alt}
          bskyHref={bskyHref}
        />
      );
  }
};

const BlueskyQuote = ({ quote }: Readonly<{ quote: QuoteEmbed }>) => {
  const href = ioriBlueskyPostPath(quote.uri);
  const avatar = safeAbsoluteUrl(quote.authorAvatar);
  const body = (
    <>
      <div class='flex items-center gap-2 mb-1 min-w-0'>
        {avatar !== undefined && (
          <img src={avatar} alt='' class='w-5 h-5 rounded-full object-cover flex-shrink-0' loading='lazy' />
        )}
        {quote.authorDisplayName !== undefined && (
          <span class='text-sm font-semibold text-ink truncate'>{quote.authorDisplayName}</span>
        )}
        <span class={`text-xs ${mutedClass} truncate`}>@{quote.authorHandle}</span>
      </div>
      {quote.text !== '' && <p class='text-sm whitespace-pre-wrap break-words text-ink'>{quote.text}</p>}
    </>
  );
  const media = quote.media === undefined ? null : (
    <div class='px-3 pb-3'>
      <BlueskyMedia media={quote.media} bskyHref={blueskyPostUrlOfUri(quote.uri)} />
    </div>
  );
  return (
    <div class={quoteCardClass}>
      {href === undefined
        ? <div class='p-3'>{body}</div>
        : (
          <a
            href={href}
            class='block rounded-md p-3 hover:bg-surface transition-colors'
          >
            {body}
          </a>
        )}
      {media}
    </div>
  );
};

const BlueskyQuoteUnavailable = ({ quote }: Readonly<{ quote: QuoteUnavailableEmbed }>) => (
  <div class={`${quoteCardClass} p-3 text-sm ${mutedClass}`}>{quoteUnavailableMessages[quote.reason]}</div>
);

const BlueskyQuoteCard = ({ quote }: Readonly<{ quote: QuoteEmbed | QuoteUnavailableEmbed }>) =>
  quote.type === 'record' ? <BlueskyQuote quote={quote} /> : <BlueskyQuoteUnavailable quote={quote} />;

const BlueskyEmbed = ({ embed, bskyHref }: Readonly<{ embed: BlueskyTimelineEmbed; bskyHref: string | undefined }>) => {
  if (embed.type === 'record' || embed.type === 'recordUnavailable') return <BlueskyQuoteCard quote={embed} />;
  if (embed.type === 'recordWithMedia') {
    return (
      <div class='space-y-2'>
        <BlueskyMedia media={embed.media} bskyHref={bskyHref} />
        <BlueskyQuoteCard quote={embed.record} />
      </div>
    );
  }
  return <BlueskyMedia media={embed} bskyHref={bskyHref} />;
};

const ReplyParent = ({ uri, label }: Readonly<{ uri: string; label: string }>) => {
  const href = ioriBlueskyPostPath(uri);
  return href === undefined
    ? <div class={postContextClass}>{label}</div>
    : (
      <a
        href={href}
        class={`${postContextClass} block hover:underline`}
      >
        {label}
      </a>
    );
};

const BlueskyReplyButton = ({ item, onReply }: Readonly<{
  item: IoriBlueskyTimelineItemBody;
  onReply: (item: IoriBlueskyTimelineItemBody) => void;
}>) => (
  <button
    type='button'
    onClick={(event: Event) => {
      event.stopPropagation();
      onReply(item);
    }}
    class={actionButtonClass('idle')}
    title='返信 (p)'
    aria-label='返信'
  >
    <svg
      xmlns='http://www.w3.org/2000/svg'
      class='h-5 w-5'
      fill='none'
      viewBox='0 0 24 24'
      stroke='currentColor'
      stroke-width='2'
    >
      <path stroke-linecap='round' stroke-linejoin='round' d='M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6' />
    </svg>
  </button>
);

const BlueskyQuoteButton = ({ item, onQuote }: Readonly<{
  item: IoriBlueskyTimelineItemBody;
  onQuote: (item: IoriBlueskyTimelineItemBody) => void;
}>) => (
  <button
    type='button'
    onClick={(event: Event) => {
      event.stopPropagation();
      onQuote(item);
    }}
    class={actionButtonClass('idle')}
    title='引用'
    aria-label='引用'
  >
    <QuoteIcon />
  </button>
);

const likeTitle = (liked: boolean, isPending: boolean): string => {
  if (isPending) return liked ? 'いいね中...' : 'いいね取り消し中...';
  return liked ? 'いいねを取り消す' : 'いいね';
};

const BlueskyLikeButton = ({ item, onLike, onUndoLike, isPending }: Readonly<{
  item: IoriBlueskyTimelineItemBody;
  onLike: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoLike: ((item: IoriBlueskyTimelineItemBody) => void) | undefined;
  isPending: boolean;
}>) => {
  const handleClick = (event: Event) => {
    event.stopPropagation();
    if (isPending) return;
    if (item.liked) {
      if (onUndoLike && confirm('いいねを取り消しますか？')) onUndoLike(item);
    } else {
      onLike(item);
    }
  };
  return (
    <button
      type='button'
      onClick={handleClick}
      class={actionButtonClass(item.liked ? 'active' : isPending ? 'pending' : 'idle')}
      aria-label={item.liked ? 'いいねを取り消す' : 'いいね'}
      title={likeTitle(item.liked, isPending)}
      disabled={isPending}
    >
      <HeartIcon filled={item.liked} />
    </button>
  );
};

const repostTitle = (reposted: boolean, isPending: boolean): string => {
  if (isPending) return reposted ? 'リポスト中...' : 'リポスト取り消し中...';
  return reposted ? 'リポストを取り消す' : 'リポスト';
};

const BlueskyRepostButton = ({ item, onRepost, onUndoRepost, isPending }: Readonly<{
  item: IoriBlueskyTimelineItemBody;
  onRepost: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoRepost: ((item: IoriBlueskyTimelineItemBody) => void) | undefined;
  isPending: boolean;
}>) => {
  const handleClick = (event: Event) => {
    event.stopPropagation();
    if (isPending) return;
    if (item.reposted) {
      if (onUndoRepost && confirm('リポストを取り消しますか？')) onUndoRepost(item);
    } else {
      onRepost(item);
    }
  };
  return (
    <button
      type='button'
      onClick={handleClick}
      class={actionButtonClass(item.reposted ? 'active' : isPending ? 'pending' : 'idle')}
      aria-label={item.reposted ? 'リポストを取り消す' : 'リポスト'}
      title={repostTitle(item.reposted, isPending)}
      disabled={isPending}
    >
      <RepostIcon filled={item.reposted} />
    </button>
  );
};

export const BlueskyTimelineItemView = ({
  item,
  dataIndex,
  isSelected,
  onReply,
  onQuote,
  onLike,
  onUndoLike,
  isLikePending,
  onRepost,
  onUndoRepost,
  isRepostPending,
  onBookmark,
  onUndoBookmark,
  onMuteThread,
  onUnmuteThread,
  onMuteAuthor,
  onBlockAuthor,
  onReportPost,
  onDeletePost,
}: Props) => {
  const avatar = safeAbsoluteUrl(item.authorAvatar);
  const postHref = ioriBlueskyPostPath(item.uri);
  const bskyHref = blueskyPostUrl(item.authorDid, item.uri);
  const profileHref = blueskyProfilePathOf(item.authorDid);
  const displayName = item.authorDisplayName ?? item.authorHandle;
  const posted = (
    <time dateTime={new Date(item.postedAt).toISOString()}>
      {Instant.formatRelative(item.postedAt as Instant)}
    </time>
  );
  const canModerate = !item.isOwn;
  const menuItems: readonly PostMenuItem[] = [
    ...(bskyHref === undefined ? [] : [
      { key: 'open-bluesky', label: 'Bluesky で開く', kind: 'link', href: bskyHref } as const,
      { key: 'copy-link', label: 'リンクをコピー', kind: 'copy', text: bskyHref } as const,
    ]),
    ...(item.bookmarked
      ? onUndoBookmark === undefined ? [] : [
        {
          key: 'bookmark',
          label: 'ブックマークを外す',
          kind: 'action',
          onSelect: () => onUndoBookmark(item),
        } as const,
      ]
      : onBookmark === undefined
      ? []
      : [{ key: 'bookmark', label: 'ブックマーク', kind: 'action', onSelect: () => onBookmark(item) } as const]),
    ...(item.threadMuted === false || item.threadMuted === null || item.threadMuted === undefined
      ? onMuteThread === undefined ? [] : [
        {
          key: 'mute-thread',
          label: 'スレッドをミュート',
          kind: 'action',
          onSelect: () => onMuteThread(item),
        } as const,
      ]
      : []),
    ...(item.threadMuted === true || item.threadMuted === null || item.threadMuted === undefined
      ? onUnmuteThread === undefined ? [] : [
        {
          key: 'unmute-thread',
          label: 'スレッドのミュートを解除',
          kind: 'action',
          onSelect: () => onUnmuteThread(item),
        } as const,
      ]
      : []),
    ...(canModerate && onMuteAuthor !== undefined
      ? [
        {
          key: 'mute',
          label: `@${item.authorHandle} をミュート`,
          kind: 'action',
          danger: true,
          onSelect: () => onMuteAuthor(item),
        } as const,
      ]
      : []),
    ...(canModerate && onBlockAuthor !== undefined
      ? [
        {
          key: 'block',
          label: `@${item.authorHandle} をブロック`,
          kind: 'action',
          danger: true,
          onSelect: () => onBlockAuthor(item),
        } as const,
      ]
      : []),
    ...(canModerate && onReportPost !== undefined
      ? [
        {
          key: 'report',
          label: 'この投稿を通報',
          kind: 'action',
          danger: true,
          onSelect: () => onReportPost(item),
        } as const,
      ]
      : []),
    ...(item.isOwn && onDeletePost !== undefined
      ? [
        {
          key: 'delete',
          label: 'この投稿を削除',
          kind: 'action',
          danger: true,
          onSelect: () => onDeletePost(item),
        } as const,
      ]
      : []),
  ];
  return (
    <article data-post-index={dataIndex} class={timelinePostClass(isSelected === true)}>
      {item.repostedByHandle !== null && (
        <div class={postContextClass}>
          {item.repostedByDid === null
            ? `@${item.repostedByHandle}`
            : <a href={blueskyProfilePathOf(item.repostedByDid)} class='hover:underline'>@{item.repostedByHandle}</a>}
          {' '}
          がリポスト
        </div>
      )}
      {item.replyParentUri !== null && (
        <ReplyParent
          uri={item.replyParentUri}
          label={item.replyParentAuthorHandle === null ? '返信' : `@${item.replyParentAuthorHandle} への返信`}
        />
      )}
      <div class='flex gap-3'>
        <a href={profileHref} class={postAvatarClass}>
          {avatar === undefined
            ? item.authorHandle.charAt(0).toUpperCase()
            : <img src={avatar} alt='' class='h-10 w-10 object-cover' loading='lazy' />}
        </a>
        <div class='min-w-0 flex-1'>
          <div class={postHeaderClass}>
            <a href={profileHref} class='group flex min-w-0 items-baseline gap-x-2'>
              <span class='max-w-full flex-shrink-0 truncate font-semibold text-ink group-hover:underline'>
                {displayName}
              </span>
              <span class='truncate text-sm text-faint'>@{item.authorHandle}</span>
            </a>
            {postHref === undefined
              ? <span class={postTimeClass} title={new Date(item.postedAt).toLocaleString()}>{posted}</span>
              : (
                <a
                  href={postHref}
                  class={`${postTimeClass} hover:underline`}
                  title={new Date(item.postedAt).toLocaleString()}
                >
                  {posted}
                </a>
              )}
          </div>
          <div class='mt-1 space-y-2'>
            {item.text !== '' && <BlueskyText text={item.text} facets={item.facets} />}
            {item.embed !== null && <BlueskyEmbed embed={item.embed} bskyHref={bskyHref} />}
          </div>
          {(onReply !== undefined || onQuote !== undefined || onLike !== undefined || onRepost !== undefined
            || menuItems.length > 0) && (
            <div class={actionRowClass}>
              {onReply !== undefined && <BlueskyReplyButton item={item} onReply={onReply} />}
              {onRepost !== undefined && (
                <BlueskyRepostButton
                  item={item}
                  onRepost={onRepost}
                  onUndoRepost={onUndoRepost}
                  isPending={isRepostPending === true}
                />
              )}
              {onQuote !== undefined && <BlueskyQuoteButton item={item} onQuote={onQuote} />}
              {onLike !== undefined && (
                <BlueskyLikeButton
                  item={item}
                  onLike={onLike}
                  onUndoLike={onUndoLike}
                  isPending={isLikePending === true}
                />
              )}
              <BookmarkButton
                bookmarked={item.bookmarked}
                onBookmark={onBookmark === undefined ? undefined : () => onBookmark(item)}
                onUndoBookmark={onUndoBookmark === undefined ? undefined : () => onUndoBookmark(item)}
              />
              <PostMenu items={menuItems} />
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
