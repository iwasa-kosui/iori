import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { ImageSlot } from './imageSlot.ts';

export type PreparedImage = Readonly<{ file: File } | { problem: string }>;

export const useImageSlot = (prepare: (file: File) => Promise<PreparedImage>) => {
  const [slot, setSlot] = useState<ImageSlot>(ImageSlot.empty);
  // 検査や縮小の途中で選び直しや取り消しをしたら、古い結果を捨てる
  const latest = useRef(0);
  const previewUrl = slot.draft.kind === 'selected' ? slot.draft.previewUrl : undefined;

  useEffect(() => {
    if (previewUrl === undefined) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const pick = useCallback(async (file: File) => {
    const request = ++latest.current;
    setSlot(ImageSlot.prepare);
    const prepared = await prepare(file).catch((): PreparedImage => ({
      problem: '画像のファイルを読み込めませんでした',
    }));
    if (request !== latest.current) return;
    if ('problem' in prepared) {
      setSlot((current) => ImageSlot.reject(current, prepared.problem));
      return;
    }
    setSlot(ImageSlot.select(prepared.file, URL.createObjectURL(prepared.file)));
  }, [prepare]);

  const remove = useCallback((hasSaved: boolean) => {
    latest.current++;
    setSlot(ImageSlot.remove(hasSaved));
  }, []);

  const reset = useCallback(() => {
    latest.current++;
    setSlot(ImageSlot.empty);
  }, []);

  return { slot, pick, remove, reset } as const;
};

export type UseImageSlotReturn = ReturnType<typeof useImageSlot>;
