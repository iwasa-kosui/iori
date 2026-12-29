import type { Child } from 'hono/jsx';

import { IORI_EMOJI_REACTION_TYPE, type Notification, type Status } from '../../adaptor/mastodon/entities.ts';
import { Instant } from '../../domain/instant/instant.ts';
import { BLUESKY_STATUS_ID_PREFIX } from '../../helper/blueskyUrl.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { accountHandle, accountHref, detailHref } from '../api/status.ts';
import { DirectMark, isDirectStatus } from './DirectMark.tsx';
import { blueskyNotificationPostHref } from './notificationPostHref.ts';
import { postTimeClass } from './styles.ts';

type Props = Readonly<{
  notification: Notification;
  recipientUsername: string;
}>;

const ioriStatusOf = (notification: Notification): Status | undefined =>
  notification.status?.id.startsWith(BLUESKY_STATUS_ID_PREFIX) ? undefined : notification.status;

const createdAtOf = (notification: Notification): Instant => Date.parse(notification.created_at) as Instant;

const PostQuote = ({
  status,
  text,
}: {
  status: Status | undefined;
  text?: string;
}) => {
  if (text !== undefined && text !== '') {
    return <div class='mt-1 line-clamp-2 whitespace-pre-wrap break-words text-sm text-muted'>{text}</div>;
  }
  if (status === undefined) return null;
  return (
    <div class='mt-1 text-sm text-muted'>
      {isDirectStatus(status) && <DirectMark />}
      {status.spoiler_text !== ''
        ? <div class='line-clamp-2'>CW: {status.spoiler_text}</div>
        : (
          <div
            class='line-clamp-2 break-words [&_a]:text-accent [&_p]:m-0'
            dangerouslySetInnerHTML={{ __html: status.content }}
          />
        )}
    </div>
  );
};

const NotificationRow = ({
  icon,
  account,
  label,
  createdAt,
  postUrl,
  children,
}: {
  icon: Child;
  account: Notification['account'];
  label: string;
  createdAt: Instant;
  postUrl?: string;
  children?: Child;
}) => {
  const handle = accountHandle(account);
  const logoUrl = safeUrl(account.avatar);
  const time = (
    <time dateTime={new Date(createdAt).toISOString()}>
      {Instant.formatRelative(createdAt)}
    </time>
  );
  return (
    <article class='flex gap-3 border-b border-line py-4'>
      <div class='flex h-10 w-10 flex-shrink-0 items-center justify-center text-muted'>{icon}</div>
      <div class='min-w-0 flex-1'>
        <div class='flex items-center gap-2'>
          <a href={accountHref(account)} class='flex min-w-0 items-center gap-2 hover:underline'>
            <span class='flex h-6 w-6 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface text-xs font-semibold text-ink'>
              {logoUrl
                ? <img src={logoUrl} alt='' class='h-6 w-6 object-cover' />
                : handle.charAt(0).toUpperCase()}
            </span>
            <span class='truncate text-sm font-semibold text-ink'>{handle}</span>
          </a>
          {postUrl === undefined
            ? <span class={postTimeClass} title={new Date(createdAt).toLocaleString()}>{time}</span>
            : (
              <a href={postUrl} class={`${postTimeClass} hover:underline`} title={new Date(createdAt).toLocaleString()}>
                {time}
              </a>
            )}
        </div>
        <div class='text-sm text-ink'>{label}</div>
        {children}
      </div>
    </article>
  );
};

const TypeIcon = ({ path, class: className }: { path: string; class?: string }) => (
  <svg class={`h-5 w-5 ${className ?? ''}`} aria-hidden='true' fill='currentColor' viewBox='0 0 20 20'>
    <path fill-rule='evenodd' clip-rule='evenodd' d={path} />
  </svg>
);

const LIKE_PATH =
  'M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z';
const REBLOG_PATH =
  'M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z';
const FOLLOW_PATH =
  'M8 9a3 3 0 100-6 3 3 0 000 6zM8 11a6 6 0 016 6H2a6 6 0 016-6zM16 7a1 1 0 10-2 0v1h-1a1 1 0 100 2h1v1a1 1 0 102 0v-1h1a1 1 0 100-2h-1V7z';
const MENTION_PATH =
  'M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z';

const LikeNotificationItem = ({ notification, recipientUsername }: Props) => {
  const status = ioriStatusOf(notification);
  const postUrl = blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? `/users/${recipientUsername}/posts/${status?.id ?? ''}`;
  return (
    <NotificationRow
      icon={<TypeIcon path={LIKE_PATH} class='text-accent' />}
      account={notification.account}
      label={notification.iori?.bluesky?.reason === 'like-via-repost' ? 'リポストにいいねしました' : 'いいねしました'}
      createdAt={createdAtOf(notification)}
      postUrl={postUrl}
    >
      <PostQuote status={status} />
    </NotificationRow>
  );
};

const ReblogNotificationItem = ({ notification, recipientUsername }: Props) => {
  const status = ioriStatusOf(notification);
  const postUrl = blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? `/users/${recipientUsername}/posts/${status?.id ?? ''}`;
  return (
    <NotificationRow
      icon={<TypeIcon path={REBLOG_PATH} />}
      account={notification.account}
      label={notification.iori?.bluesky?.reason === 'repost-via-repost'
        ? 'あなたのリポストをリポストしました'
        : 'リポストしました'}
      createdAt={createdAtOf(notification)}
      postUrl={postUrl}
    >
      <PostQuote status={status} />
    </NotificationRow>
  );
};

const FollowNotificationItem = ({ notification }: Pick<Props, 'notification'>) => (
  <NotificationRow
    icon={<TypeIcon path={FOLLOW_PATH} />}
    account={notification.account}
    label='フォローしました'
    createdAt={createdAtOf(notification)}
  />
);

const EmojiReactNotificationItem = ({ notification, recipientUsername }: Props) => {
  const { status, iori } = notification;
  const emoji = iori?.emoji ?? '';
  const safeEmojiImageUrl = safeUrl(iori?.url);
  return (
    <NotificationRow
      icon={safeEmojiImageUrl
        ? <img src={safeEmojiImageUrl} alt={emoji} class='h-6 w-6 object-contain' />
        : <span class='text-lg'>{emoji}</span>}
      account={notification.account}
      label='リアクションしました'
      createdAt={createdAtOf(notification)}
      postUrl={`/users/${recipientUsername}/posts/${status?.id ?? ''}`}
    >
      <PostQuote status={status} />
    </NotificationRow>
  );
};

const mentionLabelOf = (notification: Notification): string => {
  switch (notification.iori?.bluesky?.reason ?? notification.iori?.fediverse?.reason) {
    case 'mention':
      return 'メンションしました';
    case 'quote':
      return '引用しました';
    case 'subscribed-post':
      return '投稿しました';
    default:
      return '返信しました';
  }
};

const MentionNotificationItem = ({ notification }: Props) => {
  const status = ioriStatusOf(notification);
  const postUrl = blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? (status === undefined ? '' : detailHref(status));
  return (
    <NotificationRow
      icon={<TypeIcon path={MENTION_PATH} />}
      account={notification.account}
      label={mentionLabelOf(notification)}
      createdAt={createdAtOf(notification)}
      postUrl={postUrl}
    >
      <PostQuote status={status} text={notification.iori?.bluesky?.text} />
    </NotificationRow>
  );
};

export const NotificationItem = ({ notification, recipientUsername }: Props) => {
  switch (notification.type) {
    case 'favourite':
      return <LikeNotificationItem notification={notification} recipientUsername={recipientUsername} />;
    case 'reblog':
      return <ReblogNotificationItem notification={notification} recipientUsername={recipientUsername} />;
    case 'follow':
      return <FollowNotificationItem notification={notification} />;
    case IORI_EMOJI_REACTION_TYPE:
      return <EmojiReactNotificationItem notification={notification} recipientUsername={recipientUsername} />;
    case 'mention':
    case 'status':
      return <MentionNotificationItem notification={notification} recipientUsername={recipientUsername} />;
    default:
      return null;
  }
};
