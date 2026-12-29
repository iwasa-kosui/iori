import { useRef, useState } from 'hono/jsx';

import type { Status, Translation } from '../../adaptor/mastodon/entities.ts';
import { Instant } from '../../domain/instant/instant.ts';
import type { Visibility } from '../../domain/post/visibility.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { isMastodonApiError, translate } from '../api/mastodonClient.ts';
import { hideQuoteInline, quoteOf, quoteTargetUrls } from '../api/quote.ts';
import { accountHandle, accountHref, detailHref, displayStatus, isLocalAccount } from '../api/status.ts';
import { translationErrorMessage } from '../api/translation.ts';
import { HeartIcon, ReplyIcon, RepostIcon, SmileIcon } from './ActionIcons.tsx';
import { BlueskyCrosspostIcon } from './BlueskyCrosspostIcon.tsx';
import { toBlueskyCrosspostMark } from './blueskyCrosspostMark.ts';
import { BookmarkButton } from './BookmarkButton.tsx';
import { DirectMark, isDirectStatus } from './DirectMark.tsx';
import { EmojiPicker } from './EmojiPicker.tsx';
import { LinkPreviewCard } from './LinkPreviewCard.tsx';
import { Notice } from './Notice.tsx';
import { PollView } from './PollView.tsx';
import { PostImages } from './PostImages.tsx';
import { PostMenu, type PostMenuItem } from './PostMenu.tsx';
import { ActionButton, ActionCount, PostActions, PostAvatar, PostHeader } from './PostParts.tsx';
import { QuotedPostCard } from './QuotedPostCard.tsx';
import { QuoteIcon } from './QuoteIcon.tsx';
import {
  actionButtonClass,
  actionSlotClass,
  postContentClass,
  postContextClass,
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
  const playables = post.media_attachments.filter((attachment) =>
    attachment.type === 'video' || attachment.type === 'audio'
  );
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
  const canDelete = onDelete !== undefined && isOwner && !isDeleting;
  const handleDeleteClick = () => {
    if (canDelete && confirm('この投稿を削除しますか？')) onDelete(post.id);
  };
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
    ...(canDelete
      ? [{ key: 'delete', label: 'この投稿を削除', kind: 'action', danger: true, onSelect: handleDeleteClick } as const]
      : []),
  ];

  // Gesture states for like
  const [showHeartAnimation, setShowHeartAnimation] = useState(false);
  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const lastTapTime = useRef<number>(0);
  const isTranslatingRef = useRef(false);
  const reactionButtonRef = useRef<HTMLButtonElement>(null);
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
  const images = post.media_attachments.flatMap((attachment) => {
    const url = attachment.type === 'image' ? safeUrl(attachment.url) : undefined;
    return url === undefined ? [] : [{ src: url, href: url, alt: attachment.description ?? '' }];
  });
  const hasMedia = images.length > 0 || playables.length > 0;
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
      {repostedBy && (
        <div class={postContextClass}>
          <RepostIcon filled={false} class='h-[15px] w-[15px]' />
          <span class='truncate'>
            {repostedBy.display_name.trim() === '' ? repostedBy.username : repostedBy.display_name}がリポスト
          </span>
        </div>
      )}
      {/* Heart animation overlay */}
      {showHeartAnimation && (
        <div class='fade-in absolute inset-0 z-10 flex items-center justify-center text-like pointer-events-none'>
          <HeartIcon filled class='h-20 w-20' />
        </div>
      )}
      <PostAvatar href={accountHref(post.account)} src={logoUrl} initial={post.account.username.charAt(0)} />
      <div class='min-w-0'>
        <PostHeader
          name={authorDisplayName}
          handle={authorHandle}
          profileHref={accountHref(post.account)}
          timeHref={postDetailLink}
          timeTitle={new Date(post.created_at).toLocaleString()}
          time={
            <time dateTime={new Date(post.created_at).toISOString()}>
              {Instant.formatRelative(Date.parse(post.created_at) as Instant)}
            </time>
          }
        >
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
        </PostHeader>
        {hasSpoiler && (
          <div class='mt-0.5 flex flex-wrap items-center gap-x-3'>
            <p class='text-ink break-words'>{post.spoiler_text}</p>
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
              class={`mt-0.5 ${postContentClass}`}
              dangerouslySetInnerHTML={{ __html: contentHtml }}
            />
            {isTranslationShown && translation !== null && (
              <div class='mt-2'>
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
          <div class='mt-2.5 flex flex-wrap items-center gap-x-3 rounded-xl bg-field px-3 py-1'>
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
        {!isContentHidden && !isMediaConcealed && <PostImages images={images} />}
        {!isContentHidden && playables.length > 0 && !isMediaConcealed && (
          <div
            class='mt-2.5 space-y-2'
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
                    class='block h-auto max-h-80 w-full rounded-xl bg-black'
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
          <div class='mt-2.5'>
            <QuotedPostCard quote={quote} />
          </div>
        )}
        {/* Link previews */}
        {!isContentHidden && linkPreviews.length > 0 && (
          <div class='mt-2.5 space-y-2'>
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
        {(reactions.length > 0 || (myReactions?.length ?? 0) > 0) && (
          <div class='mt-2.5 flex flex-wrap items-center gap-1.5'>
            {reactions.map((reaction) => {
              const isMyReaction = myReactions === undefined ? reaction.me : myReactions.includes(reaction.emoji);
              const emojiUrl = safeUrl(reaction.url);

              return (
                <button
                  key={reaction.emoji}
                  type='button'
                  aria-pressed={isMyReaction ? 'true' : 'false'}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isMyReaction && onUndoEmojiReact) {
                      onUndoEmojiReact(post.id, reaction.emoji);
                    } else if (!isMyReaction && onEmojiReact) {
                      onEmojiReact(post.id, reaction.emoji);
                    }
                  }}
                  class={`relative inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-sm after:absolute after:inset-x-0 after:-inset-y-1 touch:h-9 ${
                    isMyReaction ? 'bg-accent text-white' : 'bg-field text-ink hover:bg-line'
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
                  <span>{reaction.count}</span>
                </button>
              );
            })}
          </div>
        )}
        {isDeleting && <p role='status' class='mt-2 text-sm text-muted'>削除中</p>}
        <PostActions
          aside={
            <>
              <BookmarkButton
                bookmarked={post.bookmarked}
                onBookmark={onBookmark === undefined ? undefined : () => onBookmark(post.id)}
                onUndoBookmark={onUndoBookmark === undefined ? undefined : () => onUndoBookmark(post.id)}
              />
              <PostMenu items={menuItems} />
            </>
          }
        >
          {onReply && (
            <ActionButton
              label='返信'
              title='返信 (p)'
              count={post.replies_count}
              onClick={() => onReply(post.id, post.account.acct, post.visibility, post)}
            >
              <ReplyIcon />
            </ActionButton>
          )}
          {!(onRepost || onUndoRepost) && post.reblogs_count > 0 && (
            <ActionCount label='リポスト' count={post.reblogs_count} active={post.reblogged === true}>
              <RepostIcon filled={post.reblogged === true} />
            </ActionCount>
          )}
          {(onRepost || onUndoRepost) && (
            <ActionButton
              label={post.reblogged ? 'リポストを取り消す' : 'リポスト'}
              title={isReposting
                ? 'リポスト中...'
                : isUndoingRepost
                ? 'リポスト取り消し中...'
                : post.reblogged
                ? 'リポストを取り消す'
                : 'リポスト'}
              count={post.reblogs_count}
              tone={post.reblogged ? 'active' : isReposting || isUndoingRepost ? 'pending' : 'idle'}
              disabled={isReposting || isUndoingRepost}
              onClick={handleRepostClick}
            >
              <RepostIcon filled={post.reblogged === true} />
            </ActionButton>
          )}
          {canQuote && (
            <ActionButton
              label='引用'
              onClick={(e) => {
                e.stopPropagation();
                onQuote?.(post);
              }}
            >
              <QuoteIcon />
            </ActionButton>
          )}
          {!(onLike || onUndoLike) && post.favourites_count > 0 && (
            <ActionCount label='いいね' count={post.favourites_count} active={post.favourited === true}>
              <HeartIcon filled={post.favourited === true} />
            </ActionCount>
          )}
          {(onLike || onUndoLike) && (
            <ActionButton
              label={post.favourited ? 'いいねを取り消す' : 'いいね'}
              title={isLiking
                ? 'いいね中...'
                : isUndoingLike
                ? 'いいね取り消し中...'
                : post.favourited
                ? 'いいねを取り消す'
                : 'いいね'}
              count={post.favourites_count}
              tone={post.favourited ? 'active' : isLiking || isUndoingLike ? 'pending' : 'idle'}
              disabled={isLiking || isUndoingLike}
              onClick={handleLikeClick}
            >
              <HeartIcon filled={post.favourited === true} />
            </ActionButton>
          )}
          {onEmojiReact && (
            <span class={actionSlotClass}>
              <button
                ref={reactionButtonRef}
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleEmojiPicker?.();
                }}
                class={actionButtonClass(isEmojiReacting ? 'pending' : 'idle')}
                title={isEmojiReacting ? 'リアクション中...' : 'リアクション (e)'}
                aria-label='リアクション'
                aria-expanded={isEmojiPickerOpen ? 'true' : 'false'}
                disabled={isEmojiReacting}
              >
                <SmileIcon />
              </button>
              <EmojiPicker
                isOpen={isEmojiPickerOpen ?? false}
                anchor={reactionButtonRef}
                onClose={() => onToggleEmojiPicker?.()}
                onSelect={(emoji) => {
                  onEmojiReact(post.id, emoji);
                  onToggleEmojiPicker?.();
                }}
                isLoading={isEmojiReacting}
              />
            </span>
          )}
        </PostActions>
        {translationError !== '' && <Notice tone='error'>{translationError}</Notice>}
      </div>
    </article>
  );
};
