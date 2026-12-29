import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { blueskyFeedLabel, type BlueskySavedFeedView } from '../api/blueskyFeedClient.ts';
import { blueskyFeedPagePath } from '../api/blueskyLinks.ts';
import { actorDescriptionExcerpt } from './BlueskyActorRow.tsx';
import { listRowClass, listRowHoverClass, postAvatarClass } from './styles.ts';

type Props = Readonly<{ feed: BlueskySavedFeedView }>;

export const BlueskyFeedRow = ({ feed }: Props) => {
  const label = blueskyFeedLabel(feed);
  const avatar = safeAbsoluteUrl(feed.avatar);
  const excerpt = actorDescriptionExcerpt(feed.description ?? null);
  return (
    <a href={blueskyFeedPagePath(feed.uri)} class={`${listRowClass} ${listRowHoverClass}`}>
      <span class={postAvatarClass}>
        {avatar === undefined
          ? label.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='h-11 w-11 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex flex-wrap items-baseline gap-x-2'>
          <span class='truncate font-bold text-ink'>{label}</span>
          {feed.creatorHandle !== undefined && <span class='text-sm text-muted truncate'>@{feed.creatorHandle}</span>}
        </span>
        {excerpt !== '' && <span class='block mt-1 text-sm text-ink break-words'>{excerpt}</span>}
      </span>
    </a>
  );
};
