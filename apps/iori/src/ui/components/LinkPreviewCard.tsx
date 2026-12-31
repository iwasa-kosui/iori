import { useState } from 'hono/jsx';

import type { IoriStatusExtension } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { type LinkPreviewImageLayout, linkPreviewImageLayoutOf } from './linkPreviewImageLayout.ts';
import { quoteBoxClass } from './styles.ts';

type LinkPreview = IoriStatusExtension['link_previews'][number];

type Props = Readonly<{
  preview: LinkPreview;
}>;

export const LinkPreviewCard = ({ preview }: Props) => {
  // 画像の寸法は読み込むまで分からない。OG 画像は横長が多いので、横長の枠を先に確保して表示のずれを減らす
  const [imageLayout, setImageLayout] = useState<LinkPreviewImageLayout>('wide');
  const [isImageBroken, setIsImageBroken] = useState(false);
  const previewUrl = safeUrl(preview.url);
  if (!previewUrl) return null;
  const imageUrl = safeUrl(preview.image);
  const faviconUrl = safeUrl(preview.favicon);

  const displayUrl = (() => {
    try {
      const url = new URL(previewUrl);
      return url.hostname;
    } catch {
      return previewUrl;
    }
  })();

  return (
    <a
      href={previewUrl}
      target='_blank'
      rel='noopener noreferrer'
      class={`${quoteBoxClass} hover:bg-field`}
    >
      <div class={imageLayout === 'compact' ? 'flex' : ''}>
        {imageUrl && !isImageBroken && (
          <div
            class={imageLayout === 'compact' ? 'flex-shrink-0 w-24 h-24 sm:w-32 sm:h-32' : 'w-full aspect-[1200/630]'}
          >
            <img
              src={imageUrl}
              alt={preview.title ?? 'リンクのプレビュー'}
              class='w-full h-full object-cover'
              loading='lazy'
              onLoad={(e: Event) => {
                const { naturalWidth, naturalHeight } = e.target as HTMLImageElement;
                setImageLayout(linkPreviewImageLayoutOf({ width: naturalWidth, height: naturalHeight }));
              }}
              onError={() => setIsImageBroken(true)}
            />
          </div>
        )}
        <div class='flex-1 min-w-0 p-3'>
          <div class='flex items-center gap-1 text-xs text-muted mb-1'>
            {faviconUrl && (
              <img
                src={faviconUrl}
                alt=''
                class='w-4 h-4 flex-shrink-0'
                loading='lazy'
                onError={(e: Event) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            )}
            <span class='truncate'>{preview.site_name ?? displayUrl}</span>
          </div>
          {preview.title && (
            <h4 class='text-sm font-medium text-ink line-clamp-2 mb-1'>
              {preview.title}
            </h4>
          )}
          {preview.description && (
            <p class='text-xs text-muted line-clamp-2'>
              {preview.description}
            </p>
          )}
        </div>
      </div>
    </a>
  );
};
