import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { uploadMedia } from '../../api/mastodonClient.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { attachmentBlockReason, Attachments, planSelection, uploadedMediaOf } from './attachment.ts';
import { attachmentProblem } from './imageRules.ts';

export const MAX_ATTACHMENTS = 4;

export const useAttachments = (max: number = MAX_ATTACHMENTS) => {
  const [state, setState] = useState<Attachments>(Attachments.empty);
  const stateRef = useRef(state);
  const nextKey = useRef(0);
  const previewUrls = useRef(new Set<string>());

  const apply = useCallback((change: (current: Attachments) => Attachments) => {
    stateRef.current = change(stateRef.current!);
    setState(stateRef.current);
  }, []);

  // 外した画像と、閉じた画面の画像の Object URL を解放する
  useEffect(() => {
    const inUse = new Set(state.items.map((item) => item.previewUrl));
    for (const url of previewUrls.current!) {
      if (!inUse.has(url)) {
        URL.revokeObjectURL(url);
        previewUrls.current!.delete(url);
      }
    }
  }, [state]);
  useEffect(() => () => previewUrls.current!.forEach((url) => URL.revokeObjectURL(url)), []);

  const upload = useCallback(async (key: string, file: File) => {
    try {
      const media = await uploadMedia(await downscaleImageForUpload(file));
      apply((current) => Attachments.succeed(current, key, { id: media.id, url: media.url }));
    } catch (error) {
      apply((current) => Attachments.fail(current, key, (error as Error).message));
    }
  }, []);

  const addFiles = useCallback((files: readonly File[]) => {
    if (files.length === 0) return;
    const plan = planSelection(files, Math.max(0, max - stateRef.current!.items.length), max, attachmentProblem);
    const added = plan.accepted.map((file) => {
      nextKey.current = nextKey.current! + 1;
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current!.add(previewUrl);
      return { key: `attachment-${nextKey.current}`, file, previewUrl };
    });
    apply((current) => Attachments.add(current, added, plan.problems));
    for (const entry of added) void upload(entry.key, entry.file);
  }, [max, upload]);

  const retry = useCallback((key: string) => {
    const item = stateRef.current!.items.find((candidate) => candidate.key === key);
    if (item?.kind !== 'failed') return;
    apply((current) => Attachments.retry(current, key));
    void upload(key, item.file);
  }, [upload]);

  const uploaded = uploadedMediaOf(state);

  return {
    items: state.items,
    problems: state.problems,
    uploaded,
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
