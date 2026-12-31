import type { Child } from 'hono/jsx';

import type { IoriBlueskyActorBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { blueskyProfilePageHref, isExternalHref } from '../api/blueskyLinks.ts';
import { knownContent } from '../router/knownContent.ts';
import { listRowClass, listRowHoverClass, postAvatarClass } from './styles.ts';

type Props = Readonly<{ actor: IoriBlueskyActorBody; href?: string; trailing?: Child }>;

const DESCRIPTION_MAX_LENGTH = 120;

export const actorDescriptionExcerpt = (description: string | null): string => {
  const text = (description ?? '').replace(/\s+/g, ' ').trim();
  const chars = [...text];
  return chars.length > DESCRIPTION_MAX_LENGTH ? `${chars.slice(0, DESCRIPTION_MAX_LENGTH).join('')}…` : text;
};

export const BlueskyActorRow = ({ actor, href: hrefOverride, trailing }: Props) => {
  const avatar = safeAbsoluteUrl(actor.avatar);
  const href = hrefOverride ?? blueskyProfilePageHref(actor.did);
  const excerpt = actorDescriptionExcerpt(actor.description);
  const external = isExternalHref(href);
  const hasTrailing = trailing !== undefined;
  const content = (
    <>
      <span class={postAvatarClass}>
        {avatar === undefined
          ? actor.handle.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='h-11 w-11 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex flex-wrap items-baseline gap-x-2'>
          <span class='truncate font-bold text-ink group-hover:underline'>{actor.displayName ?? actor.handle}</span>
          <span class='text-sm text-muted truncate'>@{actor.handle}</span>
          {!hasTrailing && actor.followedByMe && <span class='text-xs text-muted'>フォロー中</span>}
        </span>
        {excerpt !== '' && <span class='block mt-1 text-sm text-ink break-words'>{excerpt}</span>}
      </span>
    </>
  );
  const linkAttributes = external
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : { onClickCapture: () => knownContent.rememberBlueskyActor(actor, href) };
  if (!hasTrailing) {
    return (
      <a href={href} {...linkAttributes} class={`${listRowClass} ${listRowHoverClass}`}>
        {content}
      </a>
    );
  }
  return (
    <div class={listRowClass}>
      <a href={href} {...linkAttributes} class='group flex min-w-0 flex-1 items-start gap-3'>
        {content}
      </a>
      <div class='flex-shrink-0'>{trailing}</div>
    </div>
  );
};
