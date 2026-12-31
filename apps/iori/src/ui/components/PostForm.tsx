import { type Child, useEffect, useRef, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { PostDestination } from '../../domain/post/postDestination.ts';
import { createBlueskyPost, createStatus, updateMedia } from '../api/mastodonClient.ts';
import { blueskyReplyRemaining } from '../hooks/blueskyReply.ts';
import { useDefaultPostVisibility } from '../hooks/useDefaultPostVisibility.ts';
import { useLeaveGuard } from '../router/useLeaveGuard.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { useSendFailure } from '../router/useSendFailure.ts';
import { blueskyCrosspostNotice, sendsTextToBluesky } from './blueskyCrosspostMark.ts';
import { type BlueskyInteractionDraft, DEFAULT_BLUESKY_INTERACTION_DRAFT } from './blueskyInteractionDraft.ts';
import { BlueskyInteractionSettings } from './BlueskyInteractionSettings.tsx';
import { EyeOffIcon } from './CompactSelect.tsx';
import { MarkdownEditor } from './MarkdownEditor.tsx';
import { Notice } from './Notice.tsx';
import { DEFAULT_POST_DESTINATION } from './postDestination.ts';
import { PostDestinationSelect } from './PostDestinationSelect.tsx';
import { announcePostedDraft, onPostedDraft } from './postedDraft.ts';
import { canSubmitPost, postedNotice, type PostNotice, submitPost } from './postSubmission.ts';
import {
  type PostVisibility,
  visibilityWhenDefaultLoaded,
  visibilityWhenDestinationChanged,
} from './postVisibility.ts';
import { PostVisibilitySelect } from './PostVisibilitySelect.tsx';
import { cardClass, inputClass, primaryButtonClass } from './styles.ts';
import { AttachButton, AttachmentDropZone, AttachmentList } from './upload/AttachmentViews.tsx';
import { useAttachments } from './upload/useAttachments.ts';

type Props = Readonly<{
  id?: string;
  formId?: string;
  avatar?: Child;
  /** 1枚のカードとして置く。ダイアログの中では付けない */
  card?: boolean;
  /** Bluesky を連携していれば、全体に送る投稿でも残りの文字数を出す */
  blueskyLinked?: boolean;
  onPosted: (status: Status) => void;
}>;

export const PostForm = ({ id, formId, onPosted, avatar, card = false, blueskyLinked = false }: Props) => {
  const draftName = `draft:${formId ?? id ?? 'post-form'}`;
  const [content, setContent] = useScreenState(`${draftName}:content`, () => '');
  const media = useAttachments();
  const { uploaded, isUploading, hasImages, blockReason } = media;
  const reportFailure = useSendFailure();
  useLeaveGuard(media.items.length > 0);
  const [isPosting, setIsPosting] = useState(false);
  const [destination, setDestination] = useScreenState<PostDestination>(
    `${draftName}:destination`,
    () => DEFAULT_POST_DESTINATION,
  );
  const { defaultVisibility, isLoading: isLoadingDefault } = useDefaultPostVisibility();
  const [visibility, setVisibility] = useScreenState<PostVisibility>(
    `${draftName}:visibility`,
    () => defaultVisibility,
  );
  const [isVisibilityTouched, setIsVisibilityTouched] = useScreenState(`${draftName}:visibilityTouched`, () => false);
  const visibilityTouched = useRef(isVisibilityTouched);
  const [notice, setNotice] = useState<PostNotice | undefined>(undefined);
  const [errorText, setErrorText] = useState('');
  const [cwEnabled, setCwEnabled] = useScreenState(`${draftName}:cwEnabled`, () => false);
  const [cw, setCw] = useScreenState(`${draftName}:cw`, () => '');
  const [sensitiveChecked, setSensitiveChecked] = useState(false);
  const [blueskyInteraction, setBlueskyInteraction] = useScreenState<BlueskyInteractionDraft>(
    `${draftName}:blueskyInteraction`,
    () => DEFAULT_BLUESKY_INTERACTION_DRAFT,
  );

  const hasCw = cwEnabled && cw.trim() !== '';
  const sensitive = hasImages && (sensitiveChecked || hasCw);
  const isBlueskyOnly = destination === 'bluesky';
  const crosspostNotice = blueskyCrosspostNotice(destination, cwEnabled ? cw : '', sensitive, visibility);
  const remaining = sendsTextToBluesky(destination, blueskyLinked, visibility)
    ? blueskyReplyRemaining(content)
    : undefined;

  useEffect(() => {
    setVisibility((current) =>
      visibilityWhenDefaultLoaded(current, defaultVisibility, {
        touched: visibilityTouched.current === true,
        destination,
      })
    );
  }, [defaultVisibility]);

  // 送信中に画面を離れて戻ると、送った本文が下書きとして残っている
  useEffect(
    () =>
      onPostedDraft((posted) => {
        if (posted.draftName === draftName) setContent((current) => current === posted.content ? '' : current);
      }),
    [draftName],
  );

  const touchVisibility = (touched: boolean) => {
    visibilityTouched.current = touched;
    setIsVisibilityTouched(touched);
  };

  const handleVisibilityChange = (next: PostVisibility) => {
    touchVisibility(true);
    setVisibility(next);
  };

  const handleContentChange = (value: string) => {
    setContent(value);
    setNotice(undefined);
    setErrorText('');
  };

  const handleSubmit = async () => {
    if (
      isLoadingDefault || blockReason !== undefined || !canSubmitPost(content, isUploading, isPosting, uploaded.length)
    ) return;
    setIsPosting(true);
    setErrorText('');
    try {
      const result = await submitPost(
        {
          content,
          uploaded,
          destination,
          visibility,
          cw: cwEnabled ? cw : '',
          sensitive: hasImages && sensitiveChecked,
          ...(isBlueskyOnly ? { blueskyInteraction } : {}),
        },
        {
          create: createStatus,
          createBlueskyPost,
          updateMedia,
          onDescriptionSaved: media.markDescriptionSaved,
          onPosted,
        },
      );
      if (result.kind === 'failed') {
        reportFailure(result.message, setErrorText);
      } else {
        setContent('');
        announcePostedDraft({ draftName, content });
        media.clear();
        setDestination(DEFAULT_POST_DESTINATION);
        touchVisibility(false);
        setVisibility(defaultVisibility);
        setCwEnabled(false);
        setCw('');
        setSensitiveChecked(false);
        setBlueskyInteraction(DEFAULT_BLUESKY_INTERACTION_DRAFT);
        setNotice(postedNotice(destination, result));
      }
    } finally {
      setIsPosting(false);
    }
  };

  const handleFormSubmit = (e: Event) => {
    e.preventDefault();
    handleSubmit();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    // Command+Enter (Mac) or Ctrl+Enter (Windows/Linux) to submit
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleDestinationChange = (next: PostDestination) => {
    if (next === 'bluesky') {
      setCwEnabled(false);
      setCw('');
      setSensitiveChecked(false);
    }
    setVisibility((current) =>
      visibilityWhenDestinationChanged(current, next, defaultVisibility, visibilityTouched.current === true)
    );
    setDestination(next);
  };

  const handleCwToggle = () => {
    if (cwEnabled) setCw('');
    setCwEnabled(!cwEnabled);
  };

  const prefix = formId ?? id ?? 'post-form';

  return (
    <form
      id={formId ?? id}
      onSubmit={handleFormSubmit}
      // 本文欄の required は、画像だけの投稿まで止める
      noValidate
      class={card
        ? `${cardClass} p-3.5 md:p-4 focus-within:shadow-[var(--shadow),0_0_0_2px_rgb(var(--accent))]`
        : 'flex-shrink-0'}
    >
      <AttachmentDropZone media={media} disabled={isPosting} class={card ? '-m-3.5 p-3.5 md:-m-4 md:p-4' : '-m-2 p-2'}>
        <div class={avatar === undefined ? '' : 'grid grid-cols-[44px_minmax(0,1fr)] gap-x-3'}>
          {avatar}
          <div class='min-w-0'>
            {cwEnabled && !isBlueskyOnly && (
              <input
                type='text'
                name='spoiler_text'
                value={cw}
                onInput={(e) => setCw((e.target as HTMLInputElement).value)}
                placeholder='注意書きを入力'
                aria-label='注意書き'
                class={`${inputClass} mb-1`}
              />
            )}
            <div class={card ? '' : '[&_textarea]:min-h-[96px]'}>
              <MarkdownEditor
                value={content}
                onChange={handleContentChange}
                onKeyDown={handleKeyDown}
                placeholder='本文を入力'
                name='content'
                bare
                autoGrow
              />
            </div>
            <AttachmentList media={media} disabled={isPosting} />
            {hasImages && (
              <label class='flex min-h-10 cursor-pointer items-center gap-3 text-sm text-ink touch:min-h-11'>
                <input
                  type='checkbox'
                  role='switch'
                  checked={sensitive}
                  disabled={hasCw || isBlueskyOnly}
                  onChange={(e) => setSensitiveChecked((e.target as HTMLInputElement).checked)}
                />
                画像をセンシティブにする
              </label>
            )}
            {isBlueskyOnly && (
              <BlueskyInteractionSettings
                value={blueskyInteraction}
                onChange={setBlueskyInteraction}
                name={`${prefix}-bluesky-interaction`}
                disabled={isPosting}
              />
            )}
          </div>
        </div>
        <div class='-mx-1.5 mt-2 flex flex-wrap items-center gap-x-0.5 gap-y-1'>
          <AttachButton media={media} disabled={isPosting} />
          <button
            type='button'
            aria-pressed={cwEnabled ? 'true' : 'false'}
            disabled={isBlueskyOnly}
            aria-label='注意書き'
            title='注意書き'
            onClick={handleCwToggle}
            class={`inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-xl px-1.5 text-[14px] touch:h-11 md:gap-1.5 md:px-2.5 disabled:opacity-50 ${
              cwEnabled ? 'bg-field font-bold text-ink' : 'text-muted enabled:hover:bg-field enabled:hover:text-ink'
            }`}
          >
            <EyeOffIcon />
            {/* 狭い画面で操作の行が折り返さないように、文字は隠す */}
            <span class='hidden whitespace-nowrap sm:inline'>注意書き</span>
          </button>
          <PostVisibilitySelect
            value={visibility}
            onChange={handleVisibilityChange}
            name='visibility'
            id={`${prefix}-visibility`}
            disabled={isBlueskyOnly || isPosting}
            variant='compact'
          />
          <PostDestinationSelect
            value={destination}
            onChange={handleDestinationChange}
            name='destination'
            allowBlueskyOnly
            disabled={isPosting}
          />
          <div class='ml-auto flex items-center gap-2 md:gap-3 md:pr-1.5'>
            {remaining !== undefined && (
              <span
                data-remaining
                class={`text-sm tabular-nums ${remaining < 0 ? 'font-bold text-danger' : 'text-muted'}`}
              >
                <span class='sr-only'>Bluesky の残りの文字数</span>
                {remaining}
              </span>
            )}
            <button
              type='submit'
              disabled={!canSubmitPost(content, isUploading, isPosting, uploaded.length)
                || isLoadingDefault
                || blockReason !== undefined}
              title={blockReason}
              class={`${primaryButtonClass} !px-3.5 md:!px-5`}
            >
              投稿する
            </button>
          </div>
          {blockReason !== undefined && <p role='status' class='w-full text-right text-xs text-muted'>{blockReason}</p>}
        </div>
        {crosspostNotice !== undefined && <p class='mt-2 text-xs text-muted'>{crosspostNotice}</p>}
        {errorText !== '' && <Notice tone='error' class='mt-2'>{errorText}</Notice>}
        {notice !== undefined && (
          <p role='status' class='mt-2 text-sm text-muted'>
            {notice.message}
            {notice.href !== null && (
              <a
                href={notice.href}
                target='_blank'
                rel='noopener noreferrer'
                class='ml-2 text-accent underline'
              >
                Bluesky で開く
              </a>
            )}
          </p>
        )}
      </AttachmentDropZone>
    </form>
  );
};
