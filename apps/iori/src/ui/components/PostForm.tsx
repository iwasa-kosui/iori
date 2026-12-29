import { useEffect, useRef, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { PostDestination } from '../../domain/post/postDestination.ts';
import { createBlueskyPost, createStatus, updateMedia } from '../api/mastodonClient.ts';
import { useDefaultPostVisibility } from '../hooks/useDefaultPostVisibility.ts';
import { blueskyCrosspostNotice } from './blueskyCrosspostMark.ts';
import { type BlueskyInteractionDraft, DEFAULT_BLUESKY_INTERACTION_DRAFT } from './blueskyInteractionDraft.ts';
import { BlueskyInteractionSettings } from './BlueskyInteractionSettings.tsx';
import { MarkdownEditor } from './MarkdownEditor.tsx';
import { DEFAULT_POST_DESTINATION } from './postDestination.ts';
import { PostDestinationSelect } from './PostDestinationSelect.tsx';
import { canSubmitPost, postedNotice, type PostNotice, submitPost } from './postSubmission.ts';
import {
  type PostVisibility,
  visibilityWhenDefaultLoaded,
  visibilityWhenDestinationChanged,
} from './postVisibility.ts';
import { PostVisibilitySelect } from './PostVisibilitySelect.tsx';
import { primaryButtonClass } from './styles.ts';
import { AttachButton, AttachmentDropZone, AttachmentList } from './upload/AttachmentViews.tsx';
import { useAttachments } from './upload/useAttachments.ts';

type Props = Readonly<{
  autoGrow?: boolean;
  id?: string;
  formId?: string;
  onPosted: (status: Status) => void;
}>;

export const PostForm = ({ id, formId, onPosted, autoGrow = false }: Props) => {
  const [content, setContent] = useState('');
  const media = useAttachments();
  const { uploaded, isUploading, hasImages, blockReason } = media;
  const [isPosting, setIsPosting] = useState(false);
  const [destination, setDestination] = useState<PostDestination>(DEFAULT_POST_DESTINATION);
  const { defaultVisibility, isLoading: isLoadingDefault } = useDefaultPostVisibility();
  const [visibility, setVisibility] = useState<PostVisibility>(defaultVisibility);
  const visibilityTouched = useRef(false);
  const [notice, setNotice] = useState<PostNotice | undefined>(undefined);
  const [cwEnabled, setCwEnabled] = useState(false);
  const [cw, setCw] = useState('');
  const [sensitiveChecked, setSensitiveChecked] = useState(false);
  const [blueskyInteraction, setBlueskyInteraction] = useState<BlueskyInteractionDraft>(
    DEFAULT_BLUESKY_INTERACTION_DRAFT,
  );

  const hasCw = cwEnabled && cw.trim() !== '';
  const sensitive = hasImages && (sensitiveChecked || hasCw);
  const isBlueskyOnly = destination === 'bluesky';
  const crosspostNotice = blueskyCrosspostNotice(destination, cwEnabled ? cw : '', sensitive, visibility);

  useEffect(() => {
    setVisibility((current) =>
      visibilityWhenDefaultLoaded(current, defaultVisibility, {
        touched: visibilityTouched.current === true,
        destination,
      })
    );
  }, [defaultVisibility]);

  const handleVisibilityChange = (next: PostVisibility) => {
    visibilityTouched.current = true;
    setVisibility(next);
  };

  const handleContentChange = (value: string) => {
    setContent(value);
    setNotice(undefined);
  };

  const handleSubmit = async () => {
    if (isLoadingDefault || blockReason !== undefined || !canSubmitPost(content, isUploading, isPosting)) return;
    setIsPosting(true);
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
        alert(result.message);
      } else {
        setContent('');
        media.clear();
        setDestination(DEFAULT_POST_DESTINATION);
        visibilityTouched.current = false;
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

  return (
    <form id={formId ?? id} onSubmit={handleFormSubmit} class='flex flex-col flex-1 min-h-0'>
      <AttachmentDropZone
        media={media}
        class='flex min-h-0 flex-1 flex-col rounded-lg border border-line focus-within:border-ink'
      >
        {cwEnabled && !isBlueskyOnly && (
          <input
            type='text'
            name='spoiler_text'
            value={cw}
            onInput={(e) => setCw((e.target as HTMLInputElement).value)}
            placeholder='注意書き（CW）'
            aria-label='注意書き（CW）'
            class='m-2 mb-0 min-h-9 flex-shrink-0 rounded-md border border-line bg-transparent px-2 text-[14px] text-ink placeholder-faint touch:min-h-11'
          />
        )}
        <MarkdownEditor
          value={content}
          onChange={handleContentChange}
          onKeyDown={handleKeyDown}
          placeholder='本文を入力（⌘+Enter で投稿）'
          minHeight='150px'
          name='content'
          bare
          autoGrow={autoGrow}
        />

        <div class='min-h-0 overflow-y-auto px-3'>
          <AttachmentList media={media} disabled={isPosting} />
          {hasImages && (
            <label class='flex min-h-9 cursor-pointer items-center gap-2 text-sm text-ink touch:min-h-11'>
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
            <div class='mt-2 flex-shrink-0'>
              <BlueskyInteractionSettings
                value={blueskyInteraction}
                onChange={setBlueskyInteraction}
                name={`${formId ?? id ?? 'post-form'}-bluesky-interaction`}
                disabled={isPosting}
              />
            </div>
          )}
        </div>
        <div class='flex flex-shrink-0 flex-wrap items-center justify-end gap-1 p-2'>
          <div class='mr-auto flex flex-wrap items-center gap-1'>
            <AttachButton media={media} disabled={isPosting} />
            <button
              type='button'
              aria-pressed={cwEnabled}
              disabled={isBlueskyOnly}
              aria-label='注意書き（CW）を付ける'
              onClick={handleCwToggle}
              class={`min-h-8 rounded-md px-2 text-xs font-medium touch:min-h-11 disabled:opacity-40 ${
                cwEnabled ? 'bg-ink text-canvas' : 'bg-surface text-muted hover:text-ink'
              }`}
            >
              CW
            </button>
            <PostVisibilitySelect
              value={visibility}
              onChange={handleVisibilityChange}
              name='visibility'
              id={`${formId ?? id ?? 'post-form'}-visibility`}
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
          </div>
          <button
            type='submit'
            disabled={isPosting || isLoadingDefault || blockReason !== undefined}
            title={blockReason}
            class={`${primaryButtonClass} touch:px-3`}
          >
            投稿する
          </button>
          {blockReason !== undefined && <p role='status' class='w-full text-right text-xs text-muted'>{blockReason}</p>}
        </div>
      </AttachmentDropZone>
      {crosspostNotice !== undefined && <p class='mt-2 text-xs text-muted flex-shrink-0'>{crosspostNotice}</p>}
      {notice !== undefined && (
        <p role='status' class='mt-2 text-sm text-muted flex-shrink-0'>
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
    </form>
  );
};
