import { useEffect, useState } from 'hono/jsx';

import { secondaryButtonClass } from './styles.ts';

type Props = Readonly<{
  id: string;
  name: string;
  label: string;
  accept: string;
  shape: 'avatar' | 'banner';
  currentUrl: string | undefined;
  currentAlt: string;
}>;

export const ImageField = ({ id, name, label, accept, shape, currentUrl, currentAlt }: Props) => {
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (previewUrl === undefined) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const shownUrl = previewUrl ?? currentUrl;
  const frameClass = shape === 'avatar'
    ? 'h-12 w-12 flex-shrink-0 rounded-full bg-surface object-cover'
    : 'h-12 w-32 min-w-0 rounded-lg border border-line bg-surface object-cover';

  return (
    <div class='flex items-center gap-3'>
      {shownUrl === undefined
        ? <span class={frameClass} />
        : <img src={shownUrl} alt={previewUrl === undefined ? currentAlt : '選択した画像'} class={frameClass} />}
      <input
        id={id}
        type='file'
        name={name}
        accept={accept}
        aria-label={`${label}を変更`}
        class='peer sr-only'
        onChange={(e: Event) => {
          const file = (e.currentTarget as HTMLInputElement).files?.[0];
          setPreviewUrl(file === undefined ? undefined : URL.createObjectURL(file));
        }}
      />
      <label
        for={id}
        class={`${secondaryButtonClass} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-ink`}
      >
        変更
      </label>
    </div>
  );
};
