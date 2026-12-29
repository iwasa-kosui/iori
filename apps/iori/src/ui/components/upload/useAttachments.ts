import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { isMastodonApiError, uploadMedia } from '../../api/mastodonClient.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { attachmentBlockReason, Attachments, planSelection, selectionMessage, uploadedMediaOf } from './attachment.ts';
import { attachmentProblem, GIF_MAX_BYTES } from './imageRules.ts';

export const MAX_ATTACHMENTS = 4;

export const useAttachments = (
  { max = MAX_ATTACHMENTS, gifMaxBytes = GIF_MAX_BYTES }: Readonly<{ max?: number; gifMaxBytes?: number }> = {},
) => {
  const [state, setState] = useState<Attachments>(Attachments.empty);
  const stateRef = useRef(state);
  const nextKey = useRef(0);

  const apply = useCallback((change: (current: Attachments) => Attachments) => {
    const before = stateRef.current!;
    stateRef.current = change(before);
    Attachments.releasedPreviewUrls(before, stateRef.current).forEach((url) => URL.revokeObjectURL(url));
    setState(stateRef.current);
  }, []);

  useEffect(() => () => stateRef.current!.items.forEach((item) => URL.revokeObjectURL(item.previewUrl)), []);

  const upload = useCallback(async (key: string, file: File) => {
    try {
      const media = await uploadMedia(await downscaleImageForUpload(file));
      apply((current) => Attachments.succeed(current, key, { id: media.id, url: media.url }));
    } catch (error) {
      console.error('Failed to upload the image:', error);
      const failure = isMastodonApiError(error) && error.status === 422 ? 'rejected' : 'unreachable';
      apply((current) => Attachments.fail(current, key, failure));
    }
  }, []);

  const addFiles = useCallback((files: readonly File[]) => {
    if (files.length === 0) return;
    const plan = planSelection(
      files,
      Math.max(0, max - stateRef.current!.items.length),
      (file) => attachmentProblem(file, gifMaxBytes),
    );
    const added = plan.accepted.map((file) => {
      nextKey.current = nextKey.current! + 1;
      return { key: `attachment-${nextKey.current}`, file, previewUrl: URL.createObjectURL(file) };
    });
    apply((current) => Attachments.add(current, added, plan.notice));
    for (const entry of added) void upload(entry.key, entry.file);
  }, [max, gifMaxBytes, upload]);

  const retry = useCallback((key: string) => {
    const item = stateRef.current!.items.find((candidate) => candidate.key === key);
    if (item?.kind !== 'failed') return;
    apply((current) => Attachments.retry(current, key));
    void upload(key, item.file);
  }, [upload]);

  return {
    items: state.items,
    problem: selectionMessage(state.notice, { max, gifMaxBytes }),
    uploaded: uploadedMediaOf(state),
    hasImages: state.items.length > 0,
    isUploading: state.items.some((item) => item.kind === 'uploading'),
    blockReason: attachmentBlockReason(state),
    slotsLeft: Math.max(0, max - state.items.length),
    max,
    addFiles,
    retry,
    remove: useCallback((key: string) => apply((current) => Attachments.remove(current, key)), []),
    describe: useCallback(
      (key: string, description: string) => apply((current) => Attachments.describe(current, key, description)),
      [],
    ),
    markDescriptionSaved: useCallback(
      (mediaId: string, saved: string) => apply((current) => Attachments.markDescriptionSaved(current, mediaId, saved)),
      [],
    ),
    clear: useCallback(() => apply(() => Attachments.empty), []),
  } as const;
};

export type UseAttachmentsReturn = ReturnType<typeof useAttachments>;
