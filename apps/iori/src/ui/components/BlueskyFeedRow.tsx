import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { blueskyFeedLabel, type BlueskySavedFeedView } from '../api/blueskyFeedClient.ts';
import { blueskyFeedPagePath } from '../api/blueskyLinks.ts';
import { actorDescriptionExcerpt } from './BlueskyActorRow.tsx';

type Props = Readonly<{ feed: BlueskySavedFeedView }>;

export const BlueskyFeedRow = ({ feed }: Props) => {
  const label = blueskyFeedLabel(feed);
  const avatar = safeAbsoluteUrl(feed.avatar);
  const excerpt = actorDescriptionExcerpt(feed.description ?? null);
  return (
    <a
      href={blueskyFeedPagePath(feed.uri)}
      class='flex items-start gap-3 border-b border-line py-3 hover:bg-surface'
    >
      <span class='w-10 h-10 rounded-full bg-surface text-ink flex items-center justify-center font-semibold text-sm flex-shrink-0 overflow-hidden'>
        {avatar === undefined
          ? label.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='w-10 h-10 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex flex-wrap items-baseline gap-x-2'>
          <span class='font-semibold text-ink truncate'>{label}</span>
          {feed.creatorHandle !== undefined && <span class='text-sm text-muted truncate'>@{feed.creatorHandle}</span>}
        </span>
        {excerpt !== '' && <span class='block mt-1 text-sm text-ink break-words'>{excerpt}</span>}
      </span>
    </a>
  );
};
