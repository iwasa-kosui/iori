import { blueskyReplyExcerpt, blueskyReplyRemaining, canSendBlueskyPost } from '../hooks/blueskyReply.ts';
import type { UseBlueskyPostDialogReturn } from '../hooks/useBlueskyPostDialog.ts';
import { BlueskyInteractionSettings } from './BlueskyInteractionSettings.tsx';
import { MediaAttachButton, MediaPreviewList } from './MediaAttachments.tsx';
import { ReplyDialogShell } from './ReplyDialogShell.tsx';
import { inputClass } from './styles.ts';

type Props = Readonly<{
  dialog: UseBlueskyPostDialogReturn;
  title?: string;
  submitLabel?: string;
  placeholder?: string;
}>;

export const BlueskyReplyModal = (
  { dialog, title, submitLabel, placeholder = '返信を入力（⌘+Enter で送信）' }: Props,
) => {
  const {
    target,
    content,
    media,
    interaction,
    interactionEnabled,
    isSending,
    errorText,
    close,
    setContent,
    setInteraction,
    send,
  } = dialog;

  if (target === null) {
    return null;
  }

  const remaining = blueskyReplyRemaining(content);
  const canSubmit = canSendBlueskyPost(content, media.uploaded.length, {
    isSending,
    isUploading: media.isUploading,
  });

  return (
    <ReplyDialogShell
      title={title}
      submitLabel={submitLabel}
      onClose={close}
      onSubmit={() => void send()}
      isSending={isSending}
      canSubmit={canSubmit}
      errorText={errorText}
      target={
        <div class='mb-3 rounded-md border border-line p-3 text-sm'>
          <div class='flex flex-wrap items-baseline gap-x-2 min-w-0'>
            <span class='truncate font-semibold text-ink'>
              {target.authorDisplayName ?? target.authorHandle}
            </span>
            <span class='truncate text-muted'>@{target.authorHandle}</span>
          </div>
          <p class='mt-1 whitespace-pre-wrap break-words text-muted'>
            {blueskyReplyExcerpt(target.text)}
          </p>
        </div>
      }
      leadingActions={
        <MediaAttachButton
          isUploading={media.isUploading}
          disabled={isSending || media.slotsLeft === 0}
          onChange={media.select}
        />
      }
      counter={
        <span
          class={`mr-auto self-center text-sm ${remaining < 0 ? 'text-accent font-medium' : 'text-muted'}`}
        >
          {remaining}
        </span>
      }
    >
      <textarea
        value={content}
        onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            if (canSubmit) void send();
          }
        }}
        placeholder={placeholder}
        disabled={isSending}
        class={`${inputClass} resize-none`}
        style={{ minHeight: '150px' }}
      />
      <div class='min-h-0 overflow-y-auto'>
        <MediaPreviewList
          uploaded={media.uploaded}
          disabled={isSending}
          onRemove={media.remove}
          onDescriptionChange={media.setDescription}
        />
        {media.notice !== null && <p role='status' class='mt-2 text-sm text-danger'>{media.notice}</p>}
      </div>
      {interactionEnabled && (
        <BlueskyInteractionSettings
          value={interaction}
          onChange={setInteraction}
          name='bluesky-quote-interaction'
          disabled={isSending}
        />
      )}
    </ReplyDialogShell>
  );
};

export const BlueskyQuoteModal = ({ dialog }: Readonly<{ dialog: UseBlueskyPostDialogReturn }>) => (
  <BlueskyReplyModal
    dialog={dialog}
    title='引用'
    submitLabel='引用して投稿'
    placeholder='コメントを入力（⌘+Enter で送信）'
  />
);
