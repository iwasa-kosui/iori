import type { UseReplyDialogReturn } from '../hooks/useReplyDialog.ts';
import { MarkdownEditor } from './MarkdownEditor.tsx';
import { PostDestinationSelect } from './PostDestinationSelect.tsx';
import { hasPostBody } from './postSubmission.ts';
import { ReplyDialogShell } from './ReplyDialogShell.tsx';
import { ReplyTargetCard } from './ReplyTargetCard.tsx';
import { ReplyVisibilityControl } from './ReplyVisibilityField.tsx';

type Props = Readonly<{
  dialog: UseReplyDialogReturn;
}>;

export const FediverseReplyModal = ({ dialog }: Props) => {
  const {
    replyingToPostId,
    replyingToUsername,
    replyingToStatus,
    replyContent,
    replyDestination,
    replyVisibility,
    replyParentVisibility,
    isSendingReply,
    replyError,
    closeReplyDialog,
    setReplyContent,
    setReplyDestination,
    setReplyVisibility,
    sendReply,
    media,
  } = dialog;

  if (!replyingToPostId) {
    return null;
  }

  const hasBody = hasPostBody(replyContent, media.uploaded.length);

  const submit = () => {
    if (hasBody && media.blockReason === undefined) {
      sendReply(replyingToPostId, replyContent);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <ReplyDialogShell
      media={media}
      title={replyingToUsername ? `@${replyingToUsername} に返信` : undefined}
      onClose={closeReplyDialog}
      hasDraft={hasPostBody(replyContent, media.items.length)}
      onSubmit={submit}
      isSending={isSendingReply}
      errorText={replyError === '' ? undefined : replyError}
      canSubmit={!isSendingReply && hasBody}
      target={replyingToStatus === null ? undefined : <ReplyTargetCard status={replyingToStatus} />}
      leadingActions={
        <>
          <ReplyVisibilityControl
            value={replyVisibility}
            onChange={setReplyVisibility}
            parentVisibility={replyParentVisibility}
            disabled={isSendingReply}
            name='reply-visibility'
            id='reply-visibility'
          />
          <PostDestinationSelect
            value={replyDestination}
            onChange={setReplyDestination}
            name='reply-destination'
            disabled={isSendingReply}
          />
        </>
      }
    >
      <MarkdownEditor
        value={replyContent}
        onChange={setReplyContent}
        onKeyDown={handleKeyDown}
        placeholder='返信を入力'
        minHeight='150px'
        disabled={isSendingReply}
      />
    </ReplyDialogShell>
  );
};
