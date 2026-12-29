import { blueskyReplyExcerpt, blueskyReplyRemaining, canSendBlueskyPost } from '../hooks/blueskyReply.ts';
import type { UseBlueskyPostDialogReturn } from '../hooks/useBlueskyPostDialog.ts';
import { BlueskyInteractionSettings } from './BlueskyInteractionSettings.tsx';
import { hasPostBody } from './postSubmission.ts';
import { ReplyDialogShell } from './ReplyDialogShell.tsx';
import { inputClass, quoteBoxClass } from './styles.ts';

type Props = Readonly<{
  dialog: UseBlueskyPostDialogReturn;
  title?: string;
  submitLabel?: string;
  placeholder?: string;
}>;

export const BlueskyReplyModal = (
  { dialog, title, submitLabel, placeholder = '返信を入力' }: Props,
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
      hasDraft={hasPostBody(content, media.items.length)}
      onSubmit={() => void send()}
      isSending={isSending}
      canSubmit={canSubmit}
      errorText={errorText}
      target={
        <div class={`mb-3 ${quoteBoxClass} px-3 py-2.5 text-sm`}>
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
      media={media}
      counter={
        <span
          class={`mr-auto self-center text-sm ${remaining < 0 ? 'text-danger font-bold' : 'text-muted'}`}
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
    placeholder='コメントを入力'
  />
);
