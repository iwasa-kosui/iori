import type { Child } from 'hono/jsx';

import { IORI_EMOJI_REACTION_TYPE, type Notification, type Status } from '../../adaptor/mastodon/entities.ts';
import { Instant } from '../../domain/instant/instant.ts';
import { BLUESKY_STATUS_ID_PREFIX } from '../../helper/blueskyUrl.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { accountHandle, accountHref, detailHref } from '../api/status.ts';
import { ACTION_ATTRIBUTE } from '../keyboard/attributes.ts';
import { HeartIcon, ReplyIcon, RepostIcon } from './ActionIcons.tsx';
import { DirectMark, isDirectStatus } from './DirectMark.tsx';
import { NavIcon } from './NavIcon.tsx';
import { blueskyNotificationPostHref } from './notificationPostHref.ts';
import { QuoteIcon } from './QuoteIcon.tsx';
import { postTimeClass } from './styles.ts';

type Props = Readonly<{
  notification: Notification;
  recipientUsername: string;
  isUnread?: boolean;
}>;

type ItemProps = Readonly<Required<Props>>;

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
    return <div class='mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-muted'>{text}</div>;
  }
  if (status === undefined) return null;
  return (
    <div class='mt-0.5 text-muted'>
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
  isUnread,
  children,
}: {
  icon: Child;
  account: Notification['account'];
  label: string;
  createdAt: Instant;
  postUrl?: string;
  isUnread: boolean;
  children?: Child;
}) => {
  const handle = accountHandle(account);
  const name = (account.display_name ?? '').trim() === '' ? handle : account.display_name;
  const logoUrl = safeUrl(account.avatar);
  const href = accountHref(account);
  const time = (
    <time dateTime={new Date(createdAt).toISOString()}>
      {Instant.formatRelative(createdAt)}
    </time>
  );
  return (
    <article
      data-unread={isUnread ? 'true' : undefined}
      class={`grid grid-cols-[20px_40px_minmax(0,1fr)] gap-x-2.5 rounded-xl px-2.5 py-3 ${isUnread ? 'bg-field' : ''}`}
    >
      <div class='flex h-10 items-center justify-center text-muted'>{icon}</div>
      <a
        href={href}
        tabIndex={-1}
        aria-hidden='true'
        class='flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-line font-semibold text-ink'
      >
        {logoUrl
          ? <img src={logoUrl} alt='' class='h-10 w-10 object-cover' />
          : handle.charAt(0).toUpperCase()}
      </a>
      <div class='min-w-0'>
        {isUnread && <span class='sr-only'>未読</span>}
        <div class='flex items-start gap-x-2'>
          <p class='min-w-0 break-words text-ink'>
            <a href={href} title={`@${handle}`} class='font-bold hover:underline'>{name}</a>
            <span class='ml-1'>{label}</span>
          </p>
          {postUrl === undefined
            ? <span class={postTimeClass} title={new Date(createdAt).toLocaleString()}>{time}</span>
            : (
              <a
                href={postUrl}
                class={`${postTimeClass} -my-2 py-2 hover:underline`}
                title={new Date(createdAt).toLocaleString()}
                {...{ [ACTION_ATTRIBUTE]: 'open' }}
              >
                {time}
              </a>
            )}
        </div>
        {children}
      </div>
    </article>
  );
};

const typeIconClass = 'h-5 w-5';

const FOLLOW_PATH = 'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM2 20c1-4 3.5-6 7-6s6 2 7 6M19 8v6M16 11h6';

const LikeNotificationItem = ({ notification, recipientUsername, isUnread }: ItemProps) => {
  const status = ioriStatusOf(notification);
  const postUrl = blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? `/users/${recipientUsername}/posts/${status?.id ?? ''}`;
  return (
    <NotificationRow
      isUnread={isUnread}
      icon={
        <span class='text-like'>
          <HeartIcon filled class={typeIconClass} />
        </span>
      }
      account={notification.account}
      label={notification.iori?.bluesky?.reason === 'like-via-repost' ? 'リポストにいいねしました' : 'いいねしました'}
      createdAt={createdAtOf(notification)}
      postUrl={postUrl}
    >
      <PostQuote status={status} />
    </NotificationRow>
  );
};

const ReblogNotificationItem = ({ notification, recipientUsername, isUnread }: ItemProps) => {
  const status = ioriStatusOf(notification);
  const postUrl = blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? `/users/${recipientUsername}/posts/${status?.id ?? ''}`;
  return (
    <NotificationRow
      isUnread={isUnread}
      icon={<RepostIcon filled={false} class={typeIconClass} />}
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

const FollowNotificationItem = ({ notification, isUnread }: Omit<ItemProps, 'recipientUsername'>) => (
  <NotificationRow
    isUnread={isUnread}
    icon={<NavIcon paths={[FOLLOW_PATH]} class={typeIconClass} />}
    account={notification.account}
    label='フォローしました'
    createdAt={createdAtOf(notification)}
  />
);

const EmojiReactNotificationItem = ({ notification, recipientUsername, isUnread }: ItemProps) => {
  const { status, iori } = notification;
  const emoji = iori?.emoji ?? '';
  const safeEmojiImageUrl = safeUrl(iori?.url);
  return (
    <NotificationRow
      isUnread={isUnread}
      icon={safeEmojiImageUrl
        ? <img src={safeEmojiImageUrl} alt={emoji} class='h-5 w-5 object-contain' />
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

const MentionNotificationItem = ({ notification, isUnread }: ItemProps) => {
  const status = ioriStatusOf(notification);
  const postUrl = blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? (status === undefined ? '' : detailHref(status));
  return (
    <NotificationRow
      isUnread={isUnread}
      icon={(notification.iori?.bluesky?.reason ?? notification.iori?.fediverse?.reason) === 'quote'
        ? <QuoteIcon class={typeIconClass} />
        : <ReplyIcon class={typeIconClass} />}
      account={notification.account}
      label={mentionLabelOf(notification)}
      createdAt={createdAtOf(notification)}
      postUrl={postUrl}
    >
      <PostQuote status={status} text={notification.iori?.bluesky?.text} />
    </NotificationRow>
  );
};

export const NotificationItem = ({ notification, recipientUsername, isUnread = false }: Props) => {
  const props = { notification, recipientUsername, isUnread };
  switch (notification.type) {
    case 'favourite':
      return <LikeNotificationItem {...props} />;
    case 'reblog':
      return <ReblogNotificationItem {...props} />;
    case 'follow':
      return <FollowNotificationItem notification={notification} isUnread={isUnread} />;
    case IORI_EMOJI_REACTION_TYPE:
      return <EmojiReactNotificationItem {...props} />;
    case 'mention':
    case 'status':
      return <MentionNotificationItem {...props} />;
    default:
      return null;
  }
};
