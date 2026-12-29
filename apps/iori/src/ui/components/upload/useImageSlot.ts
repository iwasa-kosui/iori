import { useCallback, useEffect, useState } from 'hono/jsx';

import { ImageSlot } from './imageSlot.ts';

export type PreparedImage = Readonly<{ file: File } | { problem: string }>;

export const useImageSlot = (prepare: (file: File) => Promise<PreparedImage>) => {
  const [slot, setSlot] = useState<ImageSlot>(ImageSlot.current);
  const previewUrl = 'previewUrl' in slot ? slot.previewUrl : undefined;

  useEffect(() => {
    if (previewUrl === undefined) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const pick = useCallback(async (file: File) => {
    const prepared = await prepare(file);
    setSlot(
      'problem' in prepared
        ? ImageSlot.reject(prepared.problem)
        : ImageSlot.pick(prepared.file, URL.createObjectURL(prepared.file)),
    );
  }, [prepare]);

  return {
    slot,
    pick,
    remove: useCallback(() => setSlot(ImageSlot.remove()), []),
    reset: useCallback(() => setSlot(ImageSlot.current), []),
    upload: useCallback(() => setSlot((current) => ImageSlot.upload(current)), []),
    fail: useCallback((reason: string) => setSlot((current) => ImageSlot.fail(current, reason)), []),
  } as const;
};

export type UseImageSlotReturn = ReturnType<typeof useImageSlot>;
