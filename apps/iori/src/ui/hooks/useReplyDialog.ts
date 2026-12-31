import { useCallback, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { PostDestination } from '../../domain/post/postDestination.ts';
import type { Visibility } from '../../domain/post/visibility.ts';
import { createStatus, failureMessage, updateMedia } from '../api/mastodonClient.ts';
import { DEFAULT_POST_DESTINATION } from '../components/postDestination.ts';
import { replyParams, saveMediaDescriptions } from '../components/postSubmission.ts';
import type { PostVisibility } from '../components/postVisibility.ts';
import { useAttachments, type UseAttachmentsReturn } from '../components/upload/useAttachments.ts';
import { useSendFailure } from '../router/useSendFailure.ts';
import { resolveReplySubmission, type SendReplyOptions } from './replySubmission.ts';
import { useReplyVisibility } from './useReplyVisibility.ts';

export type UseReplyDialogReturn = Readonly<{
  replyingToPostId: string | null;
  replyingToUsername: string | null;
  /** 返信先の投稿。返信欄の上に見せるためのもので、渡されなかったときは null */
  replyingToStatus: Status | null;
  replyContent: string;
  replyDestination: PostDestination;
  replyVisibility: PostVisibility;
  replyParentVisibility: Visibility | undefined;
  isSendingReply: boolean;
  replyError: string;
  clearReplyError: () => void;
  openReplyDialog: (postId: string, username?: string, visibility?: Visibility, status?: Status) => void;
  closeReplyDialog: () => void;
  setReplyContent: (content: string) => void;
  setReplyDestination: (destination: PostDestination) => void;
  setReplyVisibility: (visibility: PostVisibility) => void;
  media: UseAttachmentsReturn;
  sendReply: (postId: string, content: string, options?: SendReplyOptions) => Promise<boolean>;
}>;

type UseReplyDialogProps = Readonly<{
  onReplySent?: () => void;
}>;

export const useReplyDialog = ({
  onReplySent,
}: UseReplyDialogProps = {}): UseReplyDialogReturn => {
  const [replyingToPostId, setReplyingToPostId] = useState<string | null>(null);
  const [replyingToUsername, setReplyingToUsername] = useState<string | null>(null);
  const [replyingToStatus, setReplyingToStatus] = useState<Status | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyDestination, setReplyDestination] = useState<PostDestination>(DEFAULT_POST_DESTINATION);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const reportFailure = useSendFailure();
  const [replyError, setReplyError] = useState('');
  const clearReplyError = useCallback(() => setReplyError(''), []);
  const {
    visibility: replyVisibility,
    parentVisibility: replyParentVisibility,
    setVisibility: setReplyVisibility,
    resetFor: resetVisibilityFor,
    clear: clearVisibility,
  } = useReplyVisibility();

  const media = useAttachments();
  const { clear: clearMedia } = media;

  const openReplyDialog = useCallback(
    (postId: string, username?: string, visibility?: Visibility, status?: Status) => {
      setReplyingToPostId(postId);
      setReplyingToUsername(username ?? null);
      setReplyingToStatus(status ?? null);
      setReplyContent('');
      setReplyError('');
      clearMedia();
      resetVisibilityFor(visibility);
    },
    [resetVisibilityFor],
  );

  const closeReplyDialog = useCallback(() => {
    setReplyingToPostId(null);
    setReplyingToUsername(null);
    setReplyingToStatus(null);
    setReplyContent('');
    setReplyError('');
    clearMedia();
    clearVisibility();
  }, [clearVisibility]);

  const sendReply = useCallback(
    async (postId: string, content: string, options?: SendReplyOptions): Promise<boolean> => {
      setIsSendingReply(true);
      setReplyError('');
      const { destination, visibility, parentVisibility, resetsSharedDraft } = resolveReplySubmission(
        { replyDestination, replyVisibility, replyParentVisibility },
        options,
      );
      // スレッドのフォームは添付も自分で持つ
      const attached = options === undefined ? media.uploaded : options.media ?? [];
      try {
        await saveMediaDescriptions(attached, {
          updateMedia,
          onDescriptionSaved: options?.onDescriptionSaved ?? media.markDescriptionSaved,
        });
        await createStatus(
          replyParams(
            postId,
            content,
            destination,
            parentVisibility === 'direct' ? undefined : visibility,
            attached.map(({ id }) => id),
          ),
        );
        if (resetsSharedDraft) {
          setReplyingToPostId(null);
          setReplyingToUsername(null);
          setReplyingToStatus(null);
          setReplyContent('');
          clearMedia();
          setReplyDestination(DEFAULT_POST_DESTINATION);
          clearVisibility();
        }
        onReplySent?.();
        return true;
      } catch (error) {
        console.error('Failed to send reply:', error);
        reportFailure(failureMessage('返信', error), setReplyError);
        return false;
      } finally {
        setIsSendingReply(false);
      }
    },
    [clearVisibility, media, onReplySent, replyDestination, replyParentVisibility, replyVisibility],
  );

  return {
    replyingToPostId,
    replyingToUsername,
    replyingToStatus,
    replyContent,
    replyDestination,
    replyVisibility,
    replyParentVisibility,
    isSendingReply,
    replyError,
    clearReplyError,
    openReplyDialog,
    closeReplyDialog,
    setReplyContent,
    setReplyDestination,
    setReplyVisibility,
    media,
    sendReply,
  } as const;
};
