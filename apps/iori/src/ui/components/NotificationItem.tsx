import type { Child } from 'hono/jsx';

import { IORI_EMOJI_REACTION_TYPE, type Notification, type Status } from '../../adaptor/mastodon/entities.ts';
import { Instant } from '../../domain/instant/instant.ts';
import { BLUESKY_STATUS_ID_PREFIX } from '../../helper/blueskyUrl.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { accountHandle, accountHref, detailHref } from '../api/status.ts';
import { ACTION_ATTRIBUTE } from '../keyboard/attributes.ts';
import {
  type NotificationEntry,
  type ReactionEmoji,
  type ReactionKind,
  reactionKindOf,
} from '../pages/notificationGroups.ts';
import { HeartIcon, ReplyIcon, RepostIcon, SmileIcon } from './ActionIcons.tsx';
import { DirectMark, isDirectStatus } from './DirectMark.tsx';
import { NavIcon } from './NavIcon.tsx';
import { blueskyNotificationPostHref } from './notificationPostHref.ts';
import { QuoteIcon } from './QuoteIcon.tsx';
import { iconButtonClass, postTimeClass } from './styles.ts';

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
    <div class='mt-0.5 text-muted [&_a]:relative [&_a]:z-10'>
      {isDirectStatus(status) && <DirectMark />}
      {status.spoiler_text !== ''
        ? <div class='line-clamp-2'>注意書き: {status.spoiler_text}</div>
        : (
          <div
            class='line-clamp-2 break-words [&_a]:text-accent [&_p]:m-0'
            dangerouslySetInnerHTML={{ __html: status.content }}
          />
        )}
    </div>
  );
};

const nameOf = (account: Notification['account']): string =>
  (account.display_name ?? '').trim() === '' ? accountHandle(account) : account.display_name;

const Avatar = ({ account, class: className }: { account: Notification['account']; class: string }) => {
  const logoUrl = safeUrl(account.avatar);
  return (
    <span
      class={`flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-line font-semibold text-ink ${className}`}
    >
      {logoUrl
        ? <img src={logoUrl} alt='' class='h-full w-full object-cover' loading='lazy' />
        : accountHandle(account).charAt(0).toUpperCase()}
    </span>
  );
};

/** 投稿へのリンクは、after で行の全体に広げる。行の中のほかのリンクとボタンは z-10 で上に置く */
const PostTime = ({ createdAt, postUrl }: { createdAt: Instant; postUrl?: string }) => {
  const time = (
    <time
      dateTime={new Date(createdAt).toISOString()}
      title={new Date(createdAt).toLocaleString()}
      class='relative z-[1]'
    >
      {Instant.formatRelative(createdAt)}
    </time>
  );
  return postUrl === undefined
    ? <span class={postTimeClass}>{time}</span>
    : (
      <a
        href={postUrl}
        class={`${postTimeClass} -my-2 py-2 hover:underline after:absolute after:inset-0`}
        {...{ [ACTION_ATTRIBUTE]: 'open' }}
      >
        {time}
      </a>
    );
};

const NotificationRow = ({
  icon,
  account,
  lead,
  label,
  createdAt,
  postUrl,
  isUnread,
  children,
}: {
  icon: Child;
  account: Notification['account'];
  lead?: Child;
  label: string;
  createdAt: Instant;
  postUrl?: string;
  isUnread: boolean;
  children?: Child;
}) => {
  const href = accountHref(account);
  return (
    <article
      data-unread={isUnread ? 'true' : undefined}
      class={`relative grid grid-cols-[20px_40px_minmax(0,1fr)] gap-x-2.5 rounded-xl px-2.5 py-3 ${
        isUnread ? 'bg-field' : ''
      }`}
    >
      <div class='flex h-10 items-center justify-center text-muted'>{icon}</div>
      <a href={href} tabIndex={-1} aria-hidden='true' class='relative z-10 h-10 w-10 rounded-full'>
        <Avatar account={account} class='h-10 w-10' />
      </a>
      <div class='min-w-0'>
        {isUnread && <span class='sr-only'>未読</span>}
        <div class='flex items-start gap-x-2'>
          <p class='min-w-0 break-words text-ink'>
            {lead}
            <a href={href} title={`@${accountHandle(account)}`} class='relative z-10 font-bold hover:underline'>
              {nameOf(account)}
            </a>
            <span class='ml-1'>{label}</span>
          </p>
          <PostTime createdAt={createdAt} postUrl={postUrl} />
        </div>
        {children}
      </div>
    </article>
  );
};

const typeIconClass = 'h-5 w-5';

const FOLLOW_PATH = 'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM2 20c1-4 3.5-6 7-6s6 2 7 6M19 8v6M16 11h6';

const reactionLabels: Readonly<Record<ReactionKind, string>> = {
  like: 'いいねしました',
  'like-via-repost': 'リポストにいいねしました',
  repost: 'リポストしました',
  'repost-via-repost': 'あなたのリポストをリポストしました',
  emoji: 'リアクションしました',
};

const labelOf = (notification: Notification): string => reactionLabels[reactionKindOf(notification) ?? 'like'];

const postHrefOf = (notification: Notification, recipientUsername: string): string =>
  blueskyNotificationPostHref(notification.iori?.bluesky)
    ?? `/users/${recipientUsername}/posts/${ioriStatusOf(notification)?.id ?? ''}`;

const ReactionIcon = ({ kind }: { kind: ReactionKind }) => {
  switch (kind) {
    case 'like':
    case 'like-via-repost':
      return (
        <span class='text-like'>
          <HeartIcon filled class={typeIconClass} />
        </span>
      );
    case 'repost':
    case 'repost-via-repost':
      return <RepostIcon filled={false} class={typeIconClass} />;
    case 'emoji':
      return <SmileIcon class={typeIconClass} />;
  }
};

const EmojiImage = ({ emoji, class: className }: { emoji: ReactionEmoji; class: string }) => {
  const imageUrl = safeUrl(emoji.url);
  return imageUrl
    ? <img src={imageUrl} alt={emoji.emoji} title={emoji.emoji} class={`${className} object-contain`} />
    : <span>{emoji.emoji}</span>;
};

const EmojiList = ({ emojis }: { emojis: readonly ReactionEmoji[] }) => (
  <span class='mr-1.5'>
    {emojis.map((emoji) => (
      <span key={`${emoji.emoji} ${emoji.url ?? ''}`} class='mr-0.5'>
        <EmojiImage emoji={emoji} class='inline-block h-5 w-5 align-text-bottom' />
      </span>
    ))}
  </span>
);

const LikeNotificationItem = ({ notification, recipientUsername, isUnread }: ItemProps) => (
  <NotificationRow
    isUnread={isUnread}
    icon={<ReactionIcon kind='like' />}
    account={notification.account}
    label={labelOf(notification)}
    createdAt={createdAtOf(notification)}
    postUrl={postHrefOf(notification, recipientUsername)}
  >
    <PostQuote status={ioriStatusOf(notification)} />
  </NotificationRow>
);

const ReblogNotificationItem = ({ notification, recipientUsername, isUnread }: ItemProps) => (
  <NotificationRow
    isUnread={isUnread}
    icon={<ReactionIcon kind='repost' />}
    account={notification.account}
    label={labelOf(notification)}
    createdAt={createdAtOf(notification)}
    postUrl={postHrefOf(notification, recipientUsername)}
  >
    <PostQuote status={ioriStatusOf(notification)} />
  </NotificationRow>
);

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
      label={labelOf(notification)}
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

type ReactionsEntry = Extract<NotificationEntry, { type: 'reactions' }>;

const MAX_AVATARS = 8;

// min-[390px] は screens に raw の指定があると生成されないので、メディアクエリを直接書く
const avatarVisibility = (index: number): string =>
  index < 3 ? 'flex' : index < 5 ? 'hidden [@media(min-width:390px)]:flex' : 'hidden sm:flex';

const avatarOverflows = [
  { shown: 3, class: '[@media(min-width:390px)]:hidden' },
  { shown: 5, class: 'hidden [@media(min-width:390px)_and_(max-width:639px)]:inline' },
  { shown: MAX_AVATARS, class: 'hidden sm:inline' },
] as const;

const NameLink = ({ account }: { account: Notification['account'] }) => (
  <a
    href={accountHref(account)}
    title={`@${accountHandle(account)}`}
    class='relative z-10 inline-block max-w-[8em] truncate align-bottom font-bold hover:underline sm:max-w-[14em]'
  >
    {nameOf(account)}
  </a>
);

const ReactorRow = ({ reactor }: { reactor: ReactionsEntry['reactors'][number] }) => {
  const createdAt = Date.parse(reactor.createdAt) as Instant;
  return (
    <li>
      <a href={accountHref(reactor.account)} class='group flex min-h-11 items-center gap-2.5 rounded-xl py-1.5'>
        <Avatar account={reactor.account} class='h-8 w-8 text-sm' />
        <span class='min-w-0 flex-1 leading-[1.35]'>
          <span class='block truncate font-bold text-ink group-hover:underline'>{nameOf(reactor.account)}</span>
          <span class='block truncate text-sm text-muted'>@{accountHandle(reactor.account)}</span>
        </span>
        {reactor.emojis.length > 0 && (
          <span class='flex max-w-[35%] flex-wrap justify-end gap-1 text-ink'>
            {reactor.emojis.map((emoji) => (
              <EmojiImage key={`${emoji.emoji} ${emoji.url ?? ''}`} emoji={emoji} class='h-5 w-5' />
            ))}
          </span>
        )}
        <time
          dateTime={new Date(createdAt).toISOString()}
          title={new Date(createdAt).toLocaleString()}
          class='flex-shrink-0 whitespace-nowrap text-sm text-muted'
        >
          {Instant.formatRelative(createdAt)}
        </time>
      </a>
    </li>
  );
};

type ReactionsProps = Readonly<{
  entry: ReactionsEntry;
  recipientUsername: string;
  isOpen: boolean;
  onToggle: () => void;
}>;

const ManyReactorsItem = (
  { entry, recipientUsername, representative, isOpen, onToggle }:
    & ReactionsProps
    & Readonly<{ representative: Notification }>,
) => {
  const { reactors, isUnread } = entry;
  const [first, second] = reactors;
  const label = reactionLabels[entry.kind];
  const listId = `reactors-${entry.latest.id}`;
  return (
    <article data-unread={isUnread ? 'true' : undefined} class={`rounded-xl ${isUnread ? 'bg-field' : ''}`}>
      <div class='relative grid grid-cols-[20px_minmax(0,1fr)] gap-x-2.5 px-2.5 py-3'>
        <div class='flex h-10 items-center justify-center text-muted touch:h-11'>
          <ReactionIcon kind={entry.kind} />
        </div>
        <div class='min-w-0'>
          {isUnread && <span class='sr-only'>未読</span>}
          <div class='flex h-10 items-center gap-1 touch:h-11'>
            <div class='flex min-w-0 items-center'>
              {reactors.slice(0, MAX_AVATARS).map((reactor, index) => (
                <a
                  key={reactor.account.id}
                  href={accountHref(reactor.account)}
                  title={nameOf(reactor.account)}
                  tabIndex={-1}
                  aria-hidden='true'
                  class={`relative z-10 h-10 flex-shrink-0 items-center ${index === 0 ? '' : '-ml-1 sm:ml-1'} ${
                    avatarVisibility(index)
                  }`}
                >
                  <Avatar
                    account={reactor.account}
                    class={`h-8 w-8 text-sm ring-2 ${isUnread ? 'ring-field' : 'ring-paper'}`}
                  />
                </a>
              ))}
              {avatarOverflows.map((overflow) =>
                reactors.length > overflow.shown && (
                  <span
                    key={overflow.shown}
                    aria-hidden='true'
                    class={`ml-1.5 flex-shrink-0 text-sm text-muted ${overflow.class}`}
                  >
                    +{reactors.length - overflow.shown}
                  </span>
                )
              )}
            </div>
            <PostTime createdAt={createdAtOf(entry.latest)} postUrl={postHrefOf(representative, recipientUsername)} />
            <button
              type='button'
              aria-label={`${reactors.length}人を表示`}
              aria-expanded={isOpen ? 'true' : 'false'}
              aria-controls={listId}
              onClick={onToggle}
              class={`${iconButtonClass(false)} relative z-10 -mr-2`}
            >
              <NavIcon paths={[isOpen ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6']} class='h-5 w-5' />
            </button>
          </div>
          <p class='mt-0.5 break-words text-ink'>
            {entry.emojis.length > 0 && <EmojiList emojis={entry.emojis} />}
            <span class='whitespace-nowrap'>
              <NameLink account={first!.account} />、
            </span>
            {reactors.length === 2
              ? (
                <>
                  <NameLink account={second!.account} />
                  <span class='ml-1 whitespace-nowrap'>が{label}</span>
                </>
              )
              : (
                <>
                  <span class='whitespace-nowrap'>
                    <NameLink account={second!.account} />、
                  </span>
                  <span class='whitespace-nowrap'>ほか {reactors.length - 2} 人が</span>
                  <span class='whitespace-nowrap'>{label}</span>
                </>
              )}
          </p>
          <PostQuote status={ioriStatusOf(representative)} />
        </div>
      </div>
      <ul id={listId} hidden={!isOpen} class='pb-2 pl-10 pr-2.5'>
        {reactors.map((reactor) => <ReactorRow key={reactor.account.id} reactor={reactor} />)}
      </ul>
    </article>
  );
};

export const ReactionsNotificationItem = ({ entry, recipientUsername, isOpen, onToggle }: ReactionsProps) => {
  // 同時投稿に Fediverse の反応があれば、iori の投稿を開く
  const representative = entry.notifications.find((n) => n.iori?.bluesky === undefined) ?? entry.latest;
  const [first] = entry.reactors;
  if (entry.reactors.length > 1) {
    return (
      <ManyReactorsItem
        entry={entry}
        recipientUsername={recipientUsername}
        representative={representative}
        isOpen={isOpen}
        onToggle={onToggle}
      />
    );
  }
  return (
    <NotificationRow
      isUnread={entry.isUnread}
      icon={<ReactionIcon kind={entry.kind} />}
      account={first!.account}
      lead={entry.emojis.length > 0 && <EmojiList emojis={entry.emojis} />}
      label={reactionLabels[entry.kind]}
      createdAt={createdAtOf(entry.latest)}
      postUrl={postHrefOf(representative, recipientUsername)}
    >
      <PostQuote status={ioriStatusOf(representative)} />
    </NotificationRow>
  );
};
