import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { PostDestination } from '../../domain/post/postDestination.ts';
import { canSendQuote } from '../hooks/quoteDialog.ts';
import { MarkdownEditor } from './MarkdownEditor.tsx';
import { PostDestinationSelect } from './PostDestinationSelect.tsx';
import { hasPostBody } from './postSubmission.ts';
import { QuotedPostCard } from './QuotedPostCard.tsx';
import { ReplyDialogShell } from './ReplyDialogShell.tsx';
import type { UseAttachmentsReturn } from './upload/useAttachments.ts';

type Props = Readonly<{
  target: Status;
  content: string;
  destination: PostDestination;
  isSending: boolean;
  errorText: string | undefined;
  onClose: () => void;
  onSubmit: () => void;
  onContentChange: (content: string) => void;
  onDestinationChange: (destination: PostDestination) => void;
  media?: UseAttachmentsReturn;
}>;

export const QuoteModal = ({
  target,
  content,
  destination,
  isSending,
  errorText,
  onClose,
  onSubmit,
  onContentChange,
  onDestinationChange,
  media,
}: Props) => {
  const canSubmit = canSendQuote(content, isSending, media?.uploaded.length);

  return (
    <ReplyDialogShell
      {...(media === undefined ? {} : { media })}
      title='引用'
      submitLabel='引用して投稿'
      onClose={onClose}
      hasDraft={hasPostBody(content, media?.items.length ?? 0)}
      onSubmit={() => {
        if (canSubmit) onSubmit();
      }}
      isSending={isSending}
      canSubmit={canSubmit}
      errorText={errorText}
      target={
        <div class='mb-3'>
          <QuotedPostCard quote={{ kind: 'card', status: target }} />
        </div>
      }
      leadingActions={
        <PostDestinationSelect
          value={destination}
          onChange={onDestinationChange}
          name='quote-destination'
          disabled={isSending}
        />
      }
    >
      <MarkdownEditor
        value={content}
        onChange={onContentChange}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            if (canSubmit) onSubmit();
          }
        }}
        placeholder='コメントを入力'
        minHeight='150px'
        disabled={isSending}
      />
    </ReplyDialogShell>
  );
};
