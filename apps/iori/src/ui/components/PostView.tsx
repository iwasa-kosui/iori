import { useRef, useState } from 'hono/jsx';

import type { Status, Translation } from '../../adaptor/mastodon/entities.ts';
import { Instant } from '../../domain/instant/instant.ts';
import type { Visibility } from '../../domain/post/visibility.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { isMastodonApiError, translate } from '../api/mastodonClient.ts';
import { hideQuoteInline, quoteOf, quoteTargetUrls } from '../api/quote.ts';
import { accountHandle, accountHref, detailHref, displayStatus, isLocalAccount } from '../api/status.ts';
import { translationErrorMessage } from '../api/translation.ts';
import { HeartIcon, RepostIcon } from './ActionIcons.tsx';
import { BlueskyCrosspostIcon } from './BlueskyCrosspostIcon.tsx';
import { toBlueskyCrosspostMark } from './blueskyCrosspostMark.ts';
import { BookmarkButton } from './BookmarkButton.tsx';
import { DirectMark, isDirectStatus } from './DirectMark.tsx';
import { EmojiPicker } from './EmojiPicker.tsx';
import { LinkPreviewCard } from './LinkPreviewCard.tsx';
import { Notice } from './Notice.tsx';
import { PollView } from './PollView.tsx';
import { PostMenu, type PostMenuItem } from './PostMenu.tsx';
import { QuotedPostCard } from './QuotedPostCard.tsx';
import { QuoteIcon } from './QuoteIcon.tsx';
import {
  actionButtonClass,
  actionRowClass,
  actionSlotClass,
  postAvatarClass,
  postContentClass,
  postContextClass,
  postHeaderClass,
  postTimeClass,
  textButtonClass,
  timelinePostClass,
} from './styles.ts';

type Props = Readonly<{
  status: Status;
  onLike?: (postId: string) => void;
  isLiking?: boolean;
  onUndoLike?: (postId: string) => void;
  isUndoingLike?: boolean;
  onBookmark?: (postId: string) => void;
  onUndoBookmark?: (postId: string) => void;
  onRepost?: (postId: string) => void;
  isReposting?: boolean;
  onUndoRepost?: (postId: string) => void;
  isUndoingRepost?: boolean;
  onDelete?: (postId: string) => void;
  isDeleting?: boolean;
  onEmojiReact?: (postId: string, emoji: string) => void;
  onUndoEmojiReact?: (postId: string, emoji: string) => void;
  isEmojiReacting?: boolean;
  onVote?: (postId: string, choices: readonly number[]) => Promise<void>;
  myReactions?: readonly string[];
  currentAccountId?: string;
  isLoggedIn?: boolean;
  isSelected?: boolean;
  dataIndex?: number;
  isEmojiPickerOpen?: boolean;
  onToggleEmojiPicker?: () => void;
  onReply?: (postId: string, username: string, visibility?: Visibility, status?: Status) => void;
  onQuote?: (post: Status) => void;
  onEdit?: (post: Status) => void;
  onShowThread?: (postId: string) => void;
  onMute?: (accountId: string, acct: string) => void;
  onBlock?: (accountId: string, acct: string) => void;
  onReport?: (target: Readonly<{ accountId: string; acct: string; statusId: string }>) => void;
}>;

const isOriginUri = (uri: string): boolean => uri.startsWith('https:') && !uri.includes('/api/v1/statuses/');

export const PostView = (
  {
    status,
    onLike,
    isLiking,
    onUndoLike,
    isUndoingLike,
    onBookmark,
    onUndoBookmark,
    onRepost,
    isReposting,
    onUndoRepost,
    isUndoingRepost,
    onDelete,
    isDeleting,
    onEmojiReact,
    onUndoEmojiReact,
    isEmojiReacting,
    onVote,
    myReactions,
    currentAccountId,
    isLoggedIn,
    isSelected,
    dataIndex,
    isEmojiPickerOpen,
    onToggleEmojiPicker,
    onReply,
    onQuote,
    onEdit,
    onShowThread,
    onMute,
    onBlock,
    onReport,
  }: Props,
) => {
  const post = displayStatus(status);
  const repostedBy = status.reblog === null ? undefined : status.account;
  const isLocalPost = isLocalAccount(post.account);
  const isOwner = isLocalPost && currentAccountId !== undefined && post.account.id === currentAccountId;
  const isReplyPost = post.in_reply_to_id !== null;
  const crosspostMark = post.iori?.bluesky_crosspost === undefined
    ? undefined
    : toBlueskyCrosspostMark(post.iori.bluesky_crosspost, post.visibility);
  const images = post.media_attachments.filter((attachment) => attachment.type === 'image');
  const playables = post.media_attachments.filter((attachment) =>
    attachment.type === 'video' || attachment.type === 'audio'
  );
  const hasMedia = images.length > 0 || playables.length > 0;
  const linkPreviews = post.iori?.link_previews ?? [];
  const reactions = post.iori?.reactions ?? [];
  const quote = quoteOf(post);
  const contentHtml = quote === undefined ? post.content : hideQuoteInline(post.content, quoteTargetUrls(quote));
  const postUrl = post.url ?? (!isLocalPost && isOriginUri(post.uri) ? post.uri : undefined);
  const isOtherAccount = isLoggedIn === true
    && currentAccountId !== undefined
    && post.account.id !== currentAccountId;
  const canMute = onMute !== undefined && isOtherAccount;
  const canBlock = onBlock !== undefined && isOtherAccount && !isLocalPost;
  const canReport = onReport !== undefined && isOtherAccount && !isLocalPost;
  const canQuote = onQuote !== undefined && (post.visibility === 'public' || post.visibility === 'unlisted');
  const canEdit = onEdit !== undefined && isOwner;
  const menuItems: readonly PostMenuItem[] = [
    ...(canEdit
      ? [{ key: 'edit', label: '編集', kind: 'action', onSelect: () => onEdit?.(post) } as const]
      : []),
    ...(postUrl !== undefined && !isLocalPost
      ? [{ key: 'open-original', label: '元の投稿を開く', kind: 'link', href: postUrl } as const]
      : []),
    ...(post.iori?.bluesky_crosspost?.status === 'sent' && post.iori.bluesky_crosspost.url !== null
      ? [{ key: 'open-bluesky', label: 'Bluesky で開く', kind: 'link', href: post.iori.bluesky_crosspost.url } as const]
      : []),
    ...(post.bookmarked && onUndoBookmark !== undefined
      ? [
        {
          key: 'unbookmark',
          label: 'ブックマークを外す',
          kind: 'action',
          onSelect: () => onUndoBookmark(post.id),
        } as const,
      ]
      : []),
    ...(!post.bookmarked && onBookmark !== undefined
      ? [{ key: 'bookmark', label: 'ブックマーク', kind: 'action', onSelect: () => onBookmark(post.id) } as const]
      : []),
    ...(postUrl !== undefined
      ? [{ key: 'copy-link', label: 'リンクをコピー', kind: 'copy', text: postUrl } as const]
      : []),
    ...(canMute
      ? [
        {
          key: 'mute',
          label: `@${post.account.acct} をミュート`,
          kind: 'action',
          danger: true,
          onSelect: () => onMute?.(post.account.id, post.account.acct),
        } as const,
      ]
      : []),
    ...(canBlock
      ? [
        {
          key: 'block',
          label: `@${post.account.acct} をブロック`,
          kind: 'action',
          danger: true,
          onSelect: () => onBlock?.(post.account.id, post.account.acct),
        } as const,
      ]
      : []),
    ...(canReport
      ? [
        {
          key: 'report',
          label: 'この投稿を通報',
          kind: 'action',
          danger: true,
          onSelect: () => onReport?.({ accountId: post.account.id, acct: post.account.acct, statusId: post.id }),
        } as const,
      ]
      : []),
  ];

  // Gesture states for like
  const [showHeartAnimation, setShowHeartAnimation] = useState(false);
  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const lastTapTime = useRef<number>(0);
  const isTranslatingRef = useRef(false);
  const [translation, setTranslation] = useState<Translation | null>(null);
  const [isTranslationShown, setIsTranslationShown] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationError, setTranslationError] = useState('');
  const canTranslate = isLoggedIn === true && post.visibility !== 'direct' && post.language === 'und';
  const [isSpoilerOpen, setIsSpoilerOpen] = useState(false);
  const [isSensitiveMediaShown, setIsSensitiveMediaShown] = useState(false);
  const hasSpoiler = post.spoiler_text !== '';
  const isContentHidden = hasSpoiler && !isSpoilerOpen;
  const isMediaConcealed = !hasSpoiler && post.sensitive && !isSensitiveMediaShown;

  // Generate link to post detail page
  const postDetailLink = detailHref(post);

  const triggerLike = () => {
    if (onLike && !post.favourited && !isLiking) {
      setShowHeartAnimation(true);
      onLike(post.id);
      setTimeout(() => {
        setShowHeartAnimation(false);
      }, 800);
    }
  };

  const handleLikeClick = () => {
    if (isLiking || isUndoingLike) return;

    if (post.favourited) {
      // Undo like
      if (onUndoLike) {
        if (confirm('いいねを取り消しますか？')) {
          onUndoLike(post.id);
        }
      }
    } else {
      // Like
      if (onLike) {
        onLike(post.id);
      }
    }
  };

  const handleDeleteClick = () => {
    if (isOwner && onDelete && !isDeleting) {
      if (confirm('この投稿を削除しますか？')) {
        onDelete(post.id);
      }
    }
  };

  const handleRepostClick = () => {
    if (isReposting || isUndoingRepost) return;

    if (post.reblogged) {
      // Undo repost
      if (onUndoRepost) {
        if (confirm('リポストを取り消しますか？')) {
          onUndoRepost(post.id);
        }
      }
    } else {
      // Repost
      if (onRepost) {
        if (confirm('リポストしますか？')) {
          onRepost(post.id);
        }
      }
    }
  };

  const handleTranslateClick = async () => {
    if (isTranslatingRef.current) return;
    if (translation !== null) {
      setIsTranslationShown(!isTranslationShown);
      return;
    }
    isTranslatingRef.current = true;
    setIsTranslating(true);
    setTranslationError('');
    try {
      setTranslation(await translate(post.id));
      setIsTranslationShown(true);
    } catch (error) {
      setTranslationError(translationErrorMessage(isMastodonApiError(error) ? error.status : undefined));
    } finally {
      isTranslatingRef.current = false;
      setIsTranslating(false);
    }
  };

  // Touch handlers for swipe to like
  const handleTouchStart = (e: TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (post.favourited || isLiking) return;
    if (touchStartX.current === null || touchStartY.current === null) return;

    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const deltaX = touchEndX - touchStartX.current;
    const deltaY = Math.abs(touchEndY - touchStartY.current);

    // Swipe right detection (minimum 80px, mostly horizontal)
    if (deltaX > 80 && deltaY < 50) {
      triggerLike();
    }
  };

  // Double tap detection for like
  const handleClick = (e: MouseEvent) => {
    if (post.favourited || isLiking) return;
    if (lastTapTime.current === null) return;

    const now = Date.now();
    const timeDiff = now - lastTapTime.current;

    if (timeDiff < 300 && timeDiff > 0) {
      e.preventDefault();
      triggerLike();
    }

    lastTapTime.current = now;
  };

  const canLike = onLike && !post.favourited && !isLiking;

  const logoUrl = safeUrl(post.account.avatar);
  const authorHandle = accountHandle(post.account);
  const authorDisplayName = post.account.display_name.trim() === '' ? post.account.username : post.account.display_name;

  return (
    <article
      data-post-index={dataIndex}
      class={`${timelinePostClass(isSelected === true)} ${canLike ? 'cursor-pointer' : ''}`}
      onTouchStart={canLike ? handleTouchStart : undefined}
      onTouchEnd={canLike ? handleTouchEnd : undefined}
      onClick={canLike ? handleClick : undefined}
    >
      {repostedBy && <div class={postContextClass}>{repostedBy.username} がリポスト</div>}
      {/* Heart animation overlay */}
      {showHeartAnimation && (
        <div class='absolute inset-0 flex items-center justify-center pointer-events-none z-10'>
          <svg
            class='fade-in h-20 w-20 text-accent'
            fill='currentColor'
            viewBox='0 0 24 24'
          >
            <path d='M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z' />
          </svg>
        </div>
      )}
      <div class='flex gap-3'>
        <a href={accountHref(post.account)} class={postAvatarClass}>
          {logoUrl
            ? <img src={logoUrl} alt='' class='h-10 w-10 object-cover' />
            : post.account.username.charAt(0).toUpperCase()}
        </a>
        <div class='min-w-0 flex-1'>
          <div class={postHeaderClass}>
            <a href={accountHref(post.account)} class='group flex min-w-0 items-baseline gap-x-2'>
              <span class='max-w-full flex-shrink-0 truncate font-semibold text-ink group-hover:underline'>
                {authorDisplayName}
              </span>
              <span class='truncate text-sm text-faint'>@{authorHandle}</span>
            </a>
            {post.edited_at != null && (
              <span
                title={`${new Date(post.edited_at).toLocaleString()} に編集`}
                class='flex-shrink-0 whitespace-nowrap text-xs text-muted'
              >
                編集済み
              </span>
            )}
            {isDirectStatus(post) && <DirectMark />}
            {crosspostMark !== undefined && (
              <span
                role='img'
                title={crosspostMark.title}
                aria-label={crosspostMark.label}
                class={`inline-flex flex-shrink-0 items-center self-center ${
                  crosspostMark.emphasized ? 'text-danger' : 'text-muted'
                }`}
              >
                <BlueskyCrosspostIcon kind={crosspostMark.kind} />
              </span>
            )}
            <a
              href={postDetailLink}
              class={`${postTimeClass} hover:underline`}
              title={new Date(post.created_at).toLocaleString()}
            >
              <time dateTime={new Date(post.created_at).toISOString()}>
                {Instant.formatRelative(Date.parse(post.created_at) as Instant)}
              </time>
            </a>
          </div>
          {hasSpoiler && (
            <div class='mt-1 flex flex-wrap items-center gap-x-3'>
              <p class='text-sm text-ink break-words'>{post.spoiler_text}</p>
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSpoilerOpen(!isSpoilerOpen);
                }}
                class='min-h-11 text-sm text-accent hover:underline'
              >
                {isSpoilerOpen ? '閉じる' : 'もっと見る'}
              </button>
            </div>
          )}
          {!isContentHidden && (
            <>
              <div
                class={`mt-1 ${postContentClass}`}
                dangerouslySetInnerHTML={{ __html: contentHtml }}
              />
              {isTranslationShown && translation !== null && (
                <div class='mt-2 border-t border-line pt-2'>
                  <div
                    class={postContentClass}
                    dangerouslySetInnerHTML={{ __html: translation.content }}
                  />
                  <p class='text-xs text-muted'>Workers AI で翻訳</p>
                </div>
              )}
            </>
          )}
          {!isContentHidden && post.poll !== null && (
            <PollView
              poll={post.poll}
              onVote={onVote === undefined ? undefined : (choices) => onVote(post.id, choices)}
            />
          )}
          {!isContentHidden && hasMedia && isMediaConcealed && (
            <div class='mt-2 flex items-center gap-3 rounded-md border border-line px-3 py-2'>
              <p class='text-sm text-ink'>
                {playables.length > 0 ? 'センシティブなメディアがあります' : 'センシティブな画像があります'}
              </p>
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSensitiveMediaShown(true);
                }}
                class='min-h-11 text-sm text-accent hover:underline'
              >
                表示する
              </button>
            </div>
          )}
          {!isContentHidden && images.length > 0 && !isMediaConcealed && (
            <div
              class={`mt-3 grid gap-2 ${
                images.length === 1
                  ? 'grid-cols-1'
                  : images.length === 2
                  ? 'grid-cols-2'
                  : 'grid-cols-2 md:grid-cols-3'
              }`}
            >
              {images.map((image, index) => {
                const imageUrl = safeUrl(image.url);
                if (!imageUrl) return null;
                return (
                  <a
                    key={index}
                    href={imageUrl}
                    target='_blank'
                    rel='noopener noreferrer'
                    class='block overflow-hidden rounded-lg border border-line'
                  >
                    <img
                      src={imageUrl}
                      alt={image.description || '投稿の画像'}
                      class='w-full h-auto max-h-80 object-cover'
                      loading='lazy'
                    />
                  </a>
                );
              })}
            </div>
          )}
          {!isContentHidden && playables.length > 0 && !isMediaConcealed && (
            <div
              class='mt-3 space-y-2'
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
            >
              {playables.map((attachment, index) => {
                const mediaUrl = safeUrl(attachment.url);
                if (!mediaUrl) return null;
                return attachment.type === 'video'
                  ? (
                    <video
                      key={index}
                      src={mediaUrl}
                      aria-label={attachment.description || '動画'}
                      controls
                      preload='metadata'
                      playsinline
                      class='block h-auto max-h-80 w-full rounded-lg border border-line bg-black'
                    />
                  )
                  : (
                    <audio
                      key={index}
                      src={mediaUrl}
                      aria-label={attachment.description || '音声'}
                      controls
                      preload='metadata'
                      class='block w-full'
                    />
                  );
              })}
            </div>
          )}
          {!isContentHidden && quote !== undefined && (
            <div class='mt-3'>
              <QuotedPostCard quote={quote} />
            </div>
          )}
          {/* Link previews */}
          {!isContentHidden && linkPreviews.length > 0 && (
            <div class='mt-3 space-y-2'>
              {linkPreviews.map((preview, index) => (
                <LinkPreviewCard key={`${preview.url}#${index}`} preview={preview} />
              ))}
            </div>
          )}
          {(canTranslate || (onShowThread && isReplyPost)) && (
            <div class='flex flex-wrap items-center gap-x-4'>
              {onShowThread && isReplyPost && (
                <button
                  type='button'
                  onClick={(e) => {
                    e.stopPropagation();
                    onShowThread(post.id);
                  }}
                  class={textButtonClass}
                >
                  このスレッドを表示
                </button>
              )}
              {canTranslate && (
                <button
                  type='button'
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleTranslateClick();
                  }}
                  class={textButtonClass}
                  disabled={isTranslating}
                >
                  {isTranslating
                    ? '翻訳しています'
                    : translation === null
                    ? '翻訳'
                    : isTranslationShown
                    ? '原文のみ表示'
                    : '翻訳を表示'}
                </button>
              )}
            </div>
          )}
          <div class={actionRowClass}>
            {onReply && (
              <button
                type='button'
                onClick={() => onReply(post.id, post.account.acct, post.visibility, post)}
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
            )}
            {!(onRepost || onUndoRepost) && post.reblogs_count > 0 && (
              <span class={`${actionSlotClass} text-sm ${post.reblogged ? 'text-accent' : 'text-muted'}`}>
                <RepostIcon filled={post.reblogged === true} />
                <span>{post.reblogs_count}</span>
              </span>
            )}
            {(onRepost || onUndoRepost) && (
              <button
                type='button'
                onClick={handleRepostClick}
                class={actionButtonClass(
                  post.reblogged ? 'active' : isReposting || isUndoingRepost ? 'pending' : 'idle',
                )}
                title={isReposting
                  ? 'リポスト中...'
                  : isUndoingRepost
                  ? 'リポスト取り消し中...'
                  : post.reblogged
                  ? 'リポストを取り消す'
                  : 'リポスト'}
                aria-label={post.reblogged ? 'リポストを取り消す' : 'リポスト'}
                disabled={isReposting || isUndoingRepost}
              >
                <RepostIcon filled={post.reblogged === true} />
                {post.reblogs_count > 0 && <span>{post.reblogs_count}</span>}
              </button>
            )}
            {canQuote && (
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  onQuote?.(post);
                }}
                class={actionButtonClass('idle')}
                title='引用'
                aria-label='引用'
              >
                <QuoteIcon />
              </button>
            )}
            {!(onLike || onUndoLike) && post.favourites_count > 0 && (
              <span class={`${actionSlotClass} text-sm ${post.favourited ? 'text-accent' : 'text-muted'}`}>
                <HeartIcon filled={post.favourited === true} />
                <span>{post.favourites_count}</span>
              </span>
            )}
            {(onLike || onUndoLike) && (
              <button
                type='button'
                onClick={handleLikeClick}
                class={actionButtonClass(
                  post.favourited ? 'active' : isLiking || isUndoingLike ? 'pending' : 'idle',
                )}
                title={isLiking
                  ? 'いいね中...'
                  : isUndoingLike
                  ? 'いいね取り消し中...'
                  : post.favourited
                  ? 'いいねを取り消す'
                  : 'いいね'}
                aria-label={post.favourited ? 'いいねを取り消す' : 'いいね'}
                disabled={isLiking || isUndoingLike}
              >
                <HeartIcon filled={post.favourited === true} />
                {post.favourites_count > 0 && <span>{post.favourites_count}</span>}
              </button>
            )}
            <BookmarkButton
              bookmarked={post.bookmarked}
              onBookmark={onBookmark === undefined ? undefined : () => onBookmark(post.id)}
              onUndoBookmark={onUndoBookmark === undefined ? undefined : () => onUndoBookmark(post.id)}
            />
            {onEmojiReact && (
              <div class='flex min-w-0 flex-[0_1_2.75rem]'>
                <button
                  type='button'
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleEmojiPicker?.();
                  }}
                  class={actionButtonClass(isEmojiReacting ? 'pending' : 'idle')}
                  title={isEmojiReacting ? 'リアクション中...' : 'リアクション (e)'}
                  aria-label='リアクション'
                  disabled={isEmojiReacting}
                >
                  <svg
                    xmlns='http://www.w3.org/2000/svg'
                    class='h-5 w-5'
                    fill='none'
                    viewBox='0 0 24 24'
                    stroke='currentColor'
                    stroke-width='2'
                  >
                    <path
                      stroke-linecap='round'
                      stroke-linejoin='round'
                      d='M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                    />
                  </svg>
                </button>
                <EmojiPicker
                  isOpen={isEmojiPickerOpen ?? false}
                  onClose={() => onToggleEmojiPicker?.()}
                  onSelect={(emoji) => {
                    onEmojiReact(post.id, emoji);
                    onToggleEmojiPicker?.();
                  }}
                  isLoading={isEmojiReacting}
                />
              </div>
            )}
            {isOwner && (
              <button
                type='button'
                onClick={handleDeleteClick}
                class={actionButtonClass(isDeleting ? 'pending' : 'idle')}
                title={isDeleting ? '削除中...' : '投稿を削除'}
                aria-label='投稿を削除'
                disabled={isDeleting}
              >
                <svg
                  xmlns='http://www.w3.org/2000/svg'
                  class='h-5 w-5'
                  fill='none'
                  viewBox='0 0 24 24'
                  stroke='currentColor'
                  stroke-width='2'
                >
                  <path
                    stroke-linecap='round'
                    stroke-linejoin='round'
                    d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16'
                  />
                </svg>
              </button>
            )}
            <PostMenu items={menuItems} />
          </div>
          {translationError !== '' && <Notice tone='error'>{translationError}</Notice>}
          {/* Reactions display */}
          {(reactions.length > 0 || (myReactions?.length ?? 0) > 0) && (
            <div class='mt-2 flex flex-wrap items-center gap-1'>
              {reactions.map((reaction) => {
                const isMyReaction = myReactions === undefined ? reaction.me : myReactions.includes(reaction.emoji);
                const emojiUrl = safeUrl(reaction.url);

                return (
                  <button
                    key={reaction.emoji}
                    type='button'
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isMyReaction && onUndoEmojiReact) {
                        onUndoEmojiReact(post.id, reaction.emoji);
                      } else if (!isMyReaction && onEmojiReact) {
                        onEmojiReact(post.id, reaction.emoji);
                      }
                    }}
                    class={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-sm transition-colors ${
                      isMyReaction ? 'border-accent text-accent' : 'border-line text-ink hover:bg-surface'
                    }`}
                    title={isMyReaction ? 'クリックで取り消す' : 'クリックでリアクション'}
                  >
                    {emojiUrl
                      ? (
                        <img
                          src={emojiUrl}
                          alt={reaction.emoji}
                          class='w-4 h-4 object-contain'
                        />
                      )
                      : reaction.emoji}
                    <span class='text-xs'>{reaction.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
