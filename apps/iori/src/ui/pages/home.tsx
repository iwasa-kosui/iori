import type { Child } from 'hono/jsx';
import { useEffect, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { PostDestination } from '../../domain/post/postDestination.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { readSiteName } from '../api/instanceSettings.ts';
import { fetchPublicTimeline, fetchVerifyCredentials } from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { displayStatus } from '../api/status.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from '../components/BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from '../components/BlueskyReportPostModal.tsx';
import { BlueskyStatusNotice } from '../components/BlueskyStatusNotice.tsx';
import { BlueskyTimelineItemView } from '../components/BlueskyTimelineItemView.tsx';
import { CloseButton } from '../components/CloseButton.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { EditPostModal } from '../components/EditPostModal.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { MarkdownEditor } from '../components/MarkdownEditor.tsx';
import { Modal } from '../components/Modal.tsx';
import { EmptyText, Loading } from '../components/Notice.tsx';
import { OtherScreensMenu } from '../components/OtherScreensMenu.tsx';
import { TimelinePlaceholder } from '../components/Placeholder.tsx';
import { DEFAULT_POST_DESTINATION } from '../components/postDestination.ts';
import { PostDestinationSelect } from '../components/PostDestinationSelect.tsx';
import { PostForm } from '../components/PostForm.tsx';
import { hasPostBody } from '../components/postSubmission.ts';
import { PostView } from '../components/PostView.tsx';
import { QuoteModal } from '../components/QuoteModal.tsx';
import { ReplyVisibilityControl } from '../components/ReplyVisibilityField.tsx';
import { ReportModal } from '../components/ReportModal.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { postAvatarClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from '../components/styles.ts';
import { showToast } from '../components/toast.ts';
import { AttachButton, AttachmentDropZone, AttachmentList } from '../components/upload/AttachmentViews.tsx';
import { useAttachments } from '../components/upload/useAttachments.ts';
import { TimelineProvider, useTimelineContext } from '../contexts/TimelineContext.tsx';
import { homeItemKey } from '../hooks/homeFeed.ts';
import { pullProgress, refreshResultLabel } from '../hooks/pullGesture.ts';
import { usePublicTimeline } from '../hooks/usePublicTimeline.ts';
import { ITEM_KEY_ATTRIBUTE } from '../hooks/useReadingPosition.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useReplyVisibility } from '../hooks/useReplyVisibility.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';

const usePostedHandler = () => {
  const { timeline, ui } = useTimelineContext();
  return (status: Status) => {
    timeline.prependPost(status);
    ui.setSelectedIndex(-1);
    ui.setEmojiPickerOpenForIndex(null);
  };
};

const Spinner = ({ class: className = 'h-5 w-5' }: { class?: string }) => (
  <svg class={`animate-spin ${className}`} viewBox='0 0 24 24' aria-hidden='true'>
    <circle class='opacity-20' cx='12' cy='12' r='9' stroke='currentColor' stroke-width='2.5' fill='none' />
    <path
      class='opacity-80'
      d='M21 12a9 9 0 0 0-9-9'
      stroke='currentColor'
      stroke-width='2.5'
      stroke-linecap='round'
      fill='none'
    />
  </svg>
);

/** 引っ張り具合に合わせて円弧が伸び、しきい値を越えると矢印が反転するインジケーター。 */
const PullProgressIcon = ({ progress, isArmed }: { progress: number; isArmed: boolean }) => {
  const circumference = 2 * Math.PI * 9;
  return (
    <svg
      class='h-6 w-6'
      viewBox='0 0 24 24'
      aria-hidden='true'
      style={{ transform: `rotate(${progress * 270 - 90}deg)` }}
    >
      <circle cx='12' cy='12' r='9' stroke='currentColor' stroke-width='2.5' fill='none' class='opacity-20' />
      <circle
        cx='12'
        cy='12'
        r='9'
        stroke='currentColor'
        stroke-width='2.5'
        stroke-linecap='round'
        fill='none'
        stroke-dasharray={`${circumference}`}
        stroke-dashoffset={`${circumference * (1 - progress * 0.85)}`}
      />
      <path
        d='M12 8v8m0 0l-3-3m3 3l3-3'
        stroke='currentColor'
        stroke-width='2'
        stroke-linecap='round'
        stroke-linejoin='round'
        fill='none'
        style={{
          transformOrigin: '12px 12px',
          transform: `rotate(${90 + (isArmed ? 180 : 0)}deg)`,
          transition: 'transform 150ms ease',
        }}
      />
    </svg>
  );
};

const REFRESHING_HEIGHT_PX = 56;

const PullToRefreshIndicator = () => {
  const { pullToRefresh } = useTimelineContext();
  const { pullDistance, phase, isArmed, resultCount } = pullToRefresh;
  const isDragging = phase === 'pulling';
  const height = isDragging ? pullDistance : phase === 'refreshing' || phase === 'done' ? REFRESHING_HEIGHT_PX : 0;
  const progress = pullProgress(pullDistance);

  return (
    <div
      class='flex items-end justify-center overflow-hidden'
      style={{
        height: `${height}px`,
        // 指に追従している間はアニメーションさせず、離したときだけなめらかに戻す
        transition: isDragging ? 'none' : 'height 180ms ease',
      }}
      aria-live='polite'
    >
      <div
        class='flex h-14 items-center gap-2 text-accent'
        style={{
          opacity: isDragging ? Math.max(0.15, progress) : 1,
          transition: isDragging ? 'none' : 'opacity 150ms ease',
        }}
      >
        {phase === 'refreshing'
          ? <Spinner class='h-6 w-6' />
          : phase === 'done'
          ? (
            <span class='text-sm font-medium text-muted'>
              {refreshResultLabel(resultCount)}
            </span>
          )
          : <PullProgressIcon progress={progress} isArmed={isArmed} />}
      </div>
    </div>
  );
};

/** 読んでいる位置より上に新着が届いたことを知らせるボタン。押すと先頭までなめらかにスクロールする。 */
const NewPostsPill = () => {
  const { reading, data } = useTimelineContext();
  const count = reading.unseenKeys.size;
  const isVisible = count > 0;
  const avatars = data === null
    ? []
    : data.statuses
      .filter((status) => reading.unseenKeys.has(status.id))
      .slice(0, 3)
      .map((status) => status.account);

  return (
    <div
      class='pointer-events-none fixed inset-x-0 z-30 flex justify-center'
      style={{ top: 'calc(env(safe-area-inset-top) + 12px)' }}
    >
      <button
        type='button'
        onClick={reading.scrollToTop}
        tabIndex={isVisible ? 0 : -1}
        aria-hidden={!isVisible}
        class='flex h-10 items-center gap-2 rounded-full bg-accent pl-3.5 pr-4 font-semibold text-white touch:h-11 hover:bg-accent-hover'
        style={{
          pointerEvents: isVisible ? 'auto' : 'none',
          opacity: isVisible ? 1 : 0,
          transition: 'opacity 180ms ease',
        }}
      >
        <svg class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor' aria-hidden='true'>
          <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2.5' d='M12 19V5m0 0l-6 6m6-6l6 6' />
        </svg>
        {avatars.length > 0 && (
          <span class='flex -space-x-2'>
            {avatars.map((account) => (
              <img
                key={account.id}
                src={account.avatar}
                alt=''
                class='h-5 w-5 rounded-full object-cover'
              />
            ))}
          </span>
        )}
        <span>{count}件の新しい投稿</span>
      </button>
    </div>
  );
};

const FediverseQuoteModal = () => {
  const { quote } = useTimelineContext();

  if (quote.target === null) {
    return null;
  }

  return (
    <QuoteModal
      target={quote.target}
      content={quote.content}
      destination={quote.destination}
      isSending={quote.isSending}
      errorText={quote.errorText}
      onClose={quote.close}
      onSubmit={() => void quote.send()}
      onContentChange={quote.setContent}
      onDestinationChange={quote.setDestination}
      media={quote.media}
    />
  );
};

const FediverseEditModal = () => {
  const { edit } = useTimelineContext();

  if (edit.target === null) {
    return null;
  }

  return (
    <EditPostModal
      target={edit.target}
      loadState={edit.loadState}
      content={edit.content}
      cw={edit.cw}
      sensitive={edit.sensitive}
      isSending={edit.isSending}
      errorText={edit.errorText}
      onClose={edit.close}
      onSubmit={() => void edit.send()}
      onContentChange={edit.setContent}
      onCwChange={edit.setCw}
      onSensitiveChange={edit.setSensitive}
    />
  );
};

const ThreadModal = () => {
  const { thread, actions, reply, quote, edit, reportPost, data } = useTimelineContext();
  const {
    threadModalPostId,
    threadData,
    isLoadingThread,
    closeThread,
  } = thread;
  const { isSendingReply, sendReply } = reply;
  const { actionState } = actions;
  const [replyContent, setReplyContent] = useState('');
  const [replyDestination, setReplyDestination] = useState<PostDestination>(DEFAULT_POST_DESTINATION);
  const [threadEmojiPickerPostId, setThreadEmojiPickerPostId] = useState<string | null>(null);
  const threadReplyVisibility = useReplyVisibility();
  const threadMedia = useAttachments();
  const { clear: clearThreadMedia } = threadMedia;
  const { resetFor: resetThreadReplyVisibility } = threadReplyVisibility;
  const threadParentVisibility = threadData?.currentPost?.visibility;

  useEffect(() => {
    resetThreadReplyVisibility(threadParentVisibility);
  }, [threadModalPostId, threadParentVisibility, resetThreadReplyVisibility]);

  useEffect(() => {
    setReplyContent('');
    setReplyDestination(DEFAULT_POST_DESTINATION);
    clearThreadMedia();
  }, [threadModalPostId]);

  if (!threadModalPostId) {
    return null;
  }

  const currentAccountId = data?.me.id;
  const toggleThreadEmojiPicker = (postId: string) => {
    setThreadEmojiPickerPostId((prev) => (prev === postId ? null : postId));
  };

  const hasThreadReplyBody = hasPostBody(replyContent, threadMedia.uploaded.length);

  const submitThreadReply = async () => {
    if (!hasThreadReplyBody || !threadModalPostId || threadMedia.blockReason !== undefined) return;
    const sent = await sendReply(threadModalPostId, replyContent, {
      visibility: threadReplyVisibility.visibility,
      parentVisibility: threadReplyVisibility.parentVisibility,
      destination: replyDestination,
      media: threadMedia.uploaded,
      onDescriptionSaved: threadMedia.markDescriptionSaved,
    });
    if (sent) {
      setReplyContent('');
      clearThreadMedia();
      setReplyDestination(DEFAULT_POST_DESTINATION);
      resetThreadReplyVisibility(threadParentVisibility);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void submitThreadReply();
    }
  };

  return (
    <Dialog
      label='スレッド'
      canClose={!isSendingReply}
      onClose={closeThread}
      class='h-full w-full p-4 md:h-auto md:max-h-[90vh] md:max-w-2xl md:rounded-dialog md:p-5'
    >
      <AttachmentDropZone
        media={threadMedia}
        disabled={isSendingReply}
        class='-m-4 flex min-h-0 flex-1 flex-col p-4 md:-m-5 md:p-5'
      >
        <div class='flex flex-shrink-0 items-center justify-between'>
          <h2 class='text-lg font-bold text-ink'>スレッド</h2>
          <CloseButton onClick={closeThread} />
        </div>

        {/* Thread Content */}
        <div class='mb-2 min-h-0 flex-1 overflow-y-auto [&_article]:mb-0 [&_article]:bg-transparent [&_article]:px-0 [&_article]:shadow-none'>
          {isLoadingThread
            ? <Loading />
            : threadData
            ? (
              <div>
                {threadData.ancestors.length > 0 && (
                  <>
                    {threadData.ancestors.map((post) => (
                      <div key={post.id} class='relative'>
                        <PostView
                          status={post}
                          currentAccountId={currentAccountId}
                          isLoggedIn
                          onReply={reply.openReplyDialog}
                          onQuote={quote.open}
                          onEdit={edit.open}
                          onLike={actions.like}
                          isLiking={actionState.likingPostId === post.id}
                          onUndoLike={actions.undoLike}
                          onBookmark={actions.bookmarkPost}
                          onUndoBookmark={actions.undoBookmarkPost}
                          isUndoingLike={actionState.undoingLikePostId === post.id}
                          onRepost={actions.repost}
                          isReposting={actionState.repostingPostId === post.id}
                          onUndoRepost={post.reblogged ? actions.undoRepost : undefined}
                          isUndoingRepost={actionState.undoingRepostPostId === post.id}
                          onDelete={actions.deletePost}
                          onMute={actions.muteAccount}
                          onBlock={actions.blockAccount}
                          onReport={reportPost.open}
                          isDeleting={actionState.deletingPostId === post.id}
                          onEmojiReact={actions.emojiReact}
                          onVote={actions.vote}
                          onUndoEmojiReact={actions.undoEmojiReact}
                          isEmojiReacting={actionState.emojiReactingPostId === post.id}
                          myReactions={actionState.myReactions.get(post.id)}
                          isEmojiPickerOpen={threadEmojiPickerPostId === post.id}
                          onToggleEmojiPicker={() => toggleThreadEmojiPicker(post.id)}
                        />
                      </div>
                    ))}
                  </>
                )}
                {threadData.currentPost && (
                  <div class='relative'>
                    <PostView
                      status={threadData.currentPost}
                      currentAccountId={currentAccountId}
                      isLoggedIn
                      onReply={reply.openReplyDialog}
                      onQuote={quote.open}
                      onEdit={edit.open}
                      onLike={actions.like}
                      isLiking={actionState.likingPostId === threadData.currentPost.id}
                      onUndoLike={actions.undoLike}
                      onBookmark={actions.bookmarkPost}
                      onUndoBookmark={actions.undoBookmarkPost}
                      isUndoingLike={actionState.undoingLikePostId === threadData.currentPost.id}
                      onRepost={actions.repost}
                      isReposting={actionState.repostingPostId === threadData.currentPost.id}
                      onUndoRepost={threadData.currentPost.reblogged ? actions.undoRepost : undefined}
                      isUndoingRepost={actionState.undoingRepostPostId === threadData.currentPost.id}
                      onDelete={actions.deletePost}
                      onMute={actions.muteAccount}
                      onBlock={actions.blockAccount}
                      onReport={reportPost.open}
                      isDeleting={actionState.deletingPostId === threadData.currentPost.id}
                      onEmojiReact={actions.emojiReact}
                      onVote={actions.vote}
                      onUndoEmojiReact={actions.undoEmojiReact}
                      isEmojiReacting={actionState.emojiReactingPostId === threadData.currentPost.id}
                      myReactions={actionState.myReactions.get(threadData.currentPost.id)}
                      isEmojiPickerOpen={threadEmojiPickerPostId === threadData.currentPost.id}
                      onToggleEmojiPicker={() => toggleThreadEmojiPicker(threadData.currentPost!.id)}
                    />
                  </div>
                )}
                {threadData.descendants.length > 0
                  ? (
                    <>
                      {threadData.descendants.map((post) => (
                        <div key={post.id} class='relative'>
                          <PostView
                            status={post}
                            currentAccountId={currentAccountId}
                            isLoggedIn
                            onReply={reply.openReplyDialog}
                            onQuote={quote.open}
                            onEdit={edit.open}
                            onLike={actions.like}
                            isLiking={actionState.likingPostId === post.id}
                            onUndoLike={actions.undoLike}
                            onBookmark={actions.bookmarkPost}
                            onUndoBookmark={actions.undoBookmarkPost}
                            isUndoingLike={actionState.undoingLikePostId === post.id}
                            onRepost={actions.repost}
                            isReposting={actionState.repostingPostId === post.id}
                            onUndoRepost={post.reblogged ? actions.undoRepost : undefined}
                            isUndoingRepost={actionState.undoingRepostPostId === post.id}
                            onDelete={actions.deletePost}
                            onMute={actions.muteAccount}
                            onBlock={actions.blockAccount}
                            onReport={reportPost.open}
                            isDeleting={actionState.deletingPostId === post.id}
                            onEmojiReact={actions.emojiReact}
                            onVote={actions.vote}
                            onUndoEmojiReact={actions.undoEmojiReact}
                            isEmojiReacting={actionState.emojiReactingPostId === post.id}
                            myReactions={actionState.myReactions.get(post.id)}
                            isEmojiPickerOpen={threadEmojiPickerPostId === post.id}
                            onToggleEmojiPicker={() => toggleThreadEmojiPicker(post.id)}
                          />
                        </div>
                      ))}
                    </>
                  )
                  : (
                    threadData.ancestors.length === 0
                    && !threadData.currentPost && <EmptyText>このスレッドにはまだ返信がありません</EmptyText>
                  )}
              </div>
            )
            : <EmptyText>スレッドを読み込めませんでした</EmptyText>}
        </div>

        {/* Reply Form - Fixed at bottom */}
        <div class='flex-shrink-0'>
          <MarkdownEditor
            value={replyContent}
            onChange={setReplyContent}
            onKeyDown={handleKeyDown}
            placeholder='返信を入力'
            minHeight='100px'
            disabled={isSendingReply}
          />
          <div class='-mx-1 max-h-[30dvh] overflow-y-auto px-1'>
            <AttachmentList media={threadMedia} disabled={isSendingReply} />
          </div>
          {threadMedia.blockReason !== undefined && (
            <p role='status' class='text-xs text-muted'>{threadMedia.blockReason}</p>
          )}

          {/* Action Buttons */}
          <div class='mt-3 flex flex-wrap items-center gap-2 justify-end'>
            <div class='mr-auto flex flex-wrap items-center gap-2'>
              <AttachButton media={threadMedia} disabled={isSendingReply} />
              <ReplyVisibilityControl
                value={threadReplyVisibility.visibility}
                onChange={threadReplyVisibility.setVisibility}
                parentVisibility={threadReplyVisibility.parentVisibility}
                disabled={isSendingReply || isLoadingThread}
                name='thread-reply-visibility'
                id='thread-reply-visibility'
              />
              <PostDestinationSelect
                value={replyDestination}
                onChange={setReplyDestination}
                name='thread-reply-destination'
                disabled={isSendingReply}
              />
            </div>
            <button
              type='button'
              onClick={() => void submitThreadReply()}
              class={primaryButtonClass}
              disabled={isSendingReply || !hasThreadReplyBody || threadMedia.blockReason !== undefined}
              title={threadMedia.blockReason}
            >
              {isSendingReply ? '送信中...' : '返信する'}
            </button>
          </div>
        </div>
      </AttachmentDropZone>
    </Dialog>
  );
};

const Composer = () => {
  const { data, blueskyStatus } = useTimelineContext();
  const handlePosted = usePostedHandler();

  if (!data) return null;

  const { me } = data;
  const logoUrl = safeUrl(me.avatar);
  const avatar = (
    <a href={`/users/${me.username}`} aria-label='自分のプロフィール' class={`${postAvatarClass} self-start`}>
      {logoUrl
        ? <img src={logoUrl} alt='' class='h-11 w-11 object-cover' />
        : me.username.charAt(0).toUpperCase()}
    </a>
  );

  return (
    <>
      <div class='mb-3 flex items-center justify-between md:hidden'>
        <span class='min-w-0 truncate px-1 text-[22px] font-bold text-ink'>
          {readSiteName(document, location.hostname)}
        </span>
        <OtherScreensMenu username={me.username} avatarUrl={logoUrl} />
      </div>
      <h1 class='sr-only'>ホーム</h1>
      <div class='mb-5'>
        <PostForm
          id='post'
          card
          avatar={avatar}
          blueskyLinked={blueskyStatus.status?.enabled === true}
          onPosted={handlePosted}
        />
      </div>
    </>
  );
};

const TimelineList = () => {
  const {
    data,
    items,
    actions,
    reportPost,
    blueskyLike,
    blueskyRepost,
    blueskyBookmark,
    blueskyReply,
    blueskyQuote,
    blueskyModeration,
    blueskyDelete,
    blueskyStatus,
    reply,
    quote,
    edit,
    thread,
    ui,
    reading,
    timeline,
  } = useTimelineContext();

  if (!data) return null;

  const { me } = data;
  const { actionState } = actions;
  const { selectedIndex, emojiPickerOpenForIndex, toggleEmojiPicker } = ui;

  let enteringOrder = 0;
  const wrap = (key: string, child: Child) => {
    const isEntering = reading.enteringKeys.has(key);
    const delay = isEntering ? Math.min(enteringOrder++, 8) * 40 : 0;
    return (
      <div
        key={key}
        {...{ [ITEM_KEY_ATTRIBUTE]: key }}
        style={isEntering ? { animation: `iori-timeline-enter 180ms ease ${delay}ms both` } : {}}
      >
        {child}
      </div>
    );
  };

  const hasMore = data.nextMaxId !== undefined || data.bluesky.cursor !== undefined;

  return (
    <section>
      <style>
        {`@keyframes iori-timeline-enter {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          [${ITEM_KEY_ATTRIBUTE}] { animation: none !important; }
        }`}
      </style>
      <BlueskyStatusNotice
        status={blueskyStatus.status}
        page='home'
        clientLoadFailed={timeline.blueskyLoadFailed}
      />
      {items.map((item, index) => {
        if (item.kind === 'bluesky') {
          return wrap(
            homeItemKey(item),
            <BlueskyTimelineItemView
              key={homeItemKey(item)}
              item={item.item}
              dataIndex={index}
              isSelected={selectedIndex === index}
              onReply={blueskyReply.open}
              onQuote={blueskyQuote.open}
              onLike={blueskyLike.like}
              onUndoLike={blueskyLike.undoLike}
              isLikePending={blueskyLike.pendingUris.has(item.item.uri)}
              onRepost={blueskyRepost.repost}
              onUndoRepost={blueskyRepost.undoRepost}
              isRepostPending={blueskyRepost.pendingUris.has(item.item.uri)}
              onBookmark={blueskyBookmark.bookmark}
              onUndoBookmark={blueskyBookmark.unbookmark}
              onMuteThread={blueskyModeration.onMuteThread}
              onUnmuteThread={blueskyModeration.onUnmuteThread}
              onMuteAuthor={blueskyModeration.onMuteAuthor}
              onBlockAuthor={blueskyModeration.onBlockAuthor}
              onReportPost={blueskyModeration.onReportPost}
              onDeletePost={blueskyDelete.onDeletePost}
            />,
          );
        }
        const { status } = item;
        const postId = displayStatus(status).id;

        return wrap(
          homeItemKey(item),
          <PostView
            status={status}
            {...statusActionProps(actions, status)}
            onDelete={actions.deletePost}
            onMute={actions.muteAccount}
            onBlock={actions.blockAccount}
            onReport={reportPost.open}
            isDeleting={actionState.deletingPostId === postId}
            onEmojiReact={actions.emojiReact}
            onUndoEmojiReact={actions.undoEmojiReact}
            isEmojiReacting={actionState.emojiReactingPostId === postId}
            myReactions={actionState.myReactions.get(postId)}
            currentAccountId={me.id}
            isLoggedIn
            isSelected={selectedIndex === index}
            dataIndex={index}
            isEmojiPickerOpen={emojiPickerOpenForIndex === index}
            onToggleEmojiPicker={() => toggleEmojiPicker(index)}
            onReply={reply.openReplyDialog}
            onQuote={quote.open}
            onEdit={edit.open}
            onShowThread={thread.showThread}
          />,
        );
      })}
      {hasMore && (
        <div
          class='flex justify-center py-6 text-muted'
          aria-hidden={!timeline.isLoadingMore}
        >
          <span style={{ opacity: timeline.isLoadingMore ? 1 : 0, transition: 'opacity 150ms ease' }}>
            <Spinner />
          </span>
        </div>
      )}
    </section>
  );
};

const ServerTimeline = () => {
  const { items: posts, setFirstPage, updateItem } = usePublicTimeline('local');
  const actions = useStatusListActions(updateItem);
  const reply = useReplyDialog();
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    const fetchPosts = async () => {
      try {
        const [page, loggedIn] = await Promise.all([
          fetchPublicTimeline('local'),
          fetchVerifyCredentials().then(() => true, () => false),
        ]);
        setFirstPage(page);
        setIsLoggedIn(loggedIn);
      } catch {
        // ignore
      } finally {
        setIsLoading(false);
      }
    };
    fetchPosts();
  }, []);

  if (isLoading) return <TimelinePlaceholder withComposer={false} />;

  return (
    <section>
      <FediverseReplyModal dialog={reply} />
      <div class='mb-4 flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1'>
        <h1 class='min-w-0 break-words text-xl font-bold text-ink'>
          {readSiteName(document, location.hostname)}
        </h1>
        <div class='ml-auto flex flex-shrink-0 items-center gap-3 sm:gap-4'>
          <a href='/about' class={`${textButtonClass} !text-xs sm:!text-sm`}>このサイトについて</a>
          <a href='/sign-in' class={`${secondaryButtonClass} !px-3.5 sm:!px-5`}>ログイン</a>
        </div>
      </div>
      {posts.length > 0
        ? (
          posts.map((post) => (
            <PostView
              key={post.id}
              status={post}
              isLoggedIn={isLoggedIn}
              {...statusActionProps(isLoggedIn ? actions : undefined, post)}
              onReply={isLoggedIn ? reply.openReplyDialog : undefined}
            />
          ))
        )
        : <EmptyText>まだ投稿がありません</EmptyText>}
    </section>
  );
};

const ReportPostModal = () => {
  const { reportPost } = useTimelineContext();

  useEffect(() => {
    if (reportPost.isReported) showToast('通報しました');
  }, [reportPost.isReported]);

  return (
    <ReportModal
      targetLabel={reportPost.target === null ? '' : `@${reportPost.target.acct} の投稿`}
      isOpen={reportPost.target !== null}
      isSubmitting={reportPost.isReporting}
      error={reportPost.error}
      onSubmit={reportPost.submit}
      onClose={reportPost.close}
    />
  );
};

const HomePage = () => {
  const { timeline, reply, blueskyReply, blueskyQuote, blueskyModeration, blueskyStatus } = useTimelineContext();
  const handlePosted = usePostedHandler();
  const isTimelineReady = timeline.state.status === 'success';

  useEffect(() => {
    if (!isTimelineReady || window.location.hash !== '#post-modal') return;
    if (document.getElementById('post-modal') === null) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    window.location.replace('#post-modal');
  }, [isTimelineReady]);

  if (timeline.state.status === 'loading') {
    return <TimelinePlaceholder withComposer={readIsLoggedIn(document)} />;
  }

  if (timeline.state.status === 'error') {
    return <ServerTimeline />;
  }

  return (
    <>
      <Composer />
      <Modal id='post-modal' fullScreen>
        <PostForm
          formId='post-modal-form'
          blueskyLinked={blueskyStatus.status?.enabled === true}
          onPosted={(status) => {
            handlePosted(status);
            if (window.location.hash === '#post-modal') window.location.replace('#');
          }}
        />
      </Modal>
      <PullToRefreshIndicator />
      <NewPostsPill />
      <FediverseReplyModal dialog={reply} />
      <BlueskyReplyModal dialog={blueskyReply} />
      <BlueskyQuoteModal dialog={blueskyQuote} />
      <ThreadModal />
      <FediverseQuoteModal />
      <FediverseEditModal />
      <ReportPostModal />
      <BlueskyReportPostModal reportDialog={blueskyModeration.reportDialog} notice={blueskyModeration.notice} />
      <TimelineList />
    </>
  );
};

const App = () => {
  return (
    <TimelineProvider>
      <HomePage />
    </TimelineProvider>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<App />, root);
}
