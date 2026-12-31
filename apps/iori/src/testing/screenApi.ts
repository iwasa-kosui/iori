import type { Account, CredentialAccount, Notification, Status } from '../adaptor/mastodon/entities.ts';
import type {
  IoriBlueskyChatConvoBody,
  IoriBlueskyThreadResponse,
  IoriBlueskyTimelineItemBody,
} from '../adaptor/routes/workerIoriBlueskyRouter.ts';
import type { PostWithAuthor } from '../domain/post/post.ts';
import { postToStatus } from '../ui/legacyConversion.ts';

const NOW = Date.UTC(2026, 0, 2, 3, 4, 5);

const post = {
  type: 'local',
  postId: 'post-1',
  actorId: 'account-1',
  userId: 'user-1',
  username: 'alice',
  content: '<p>Fediverse の本文</p>',
  createdAt: NOW,
  logoUri: undefined,
  liked: false,
  reposted: false,
  inReplyToUri: null,
  summary: null,
  sensitive: false,
  images: [],
  likeCount: 0,
  repostCount: 0,
  reactions: [],
  linkPreviews: [],
} as unknown as PostWithAuthor;

export const localStatus: Status = postToStatus(post);
export const localAccount: Account = { ...localStatus.account, id: 'account-1', display_name: 'アリス' };
export const remoteAccount: Account = {
  ...localAccount,
  id: 'account-2',
  username: 'bob',
  acct: 'bob@remote.example',
  display_name: 'ボブ',
  url: 'https://remote.example/users/bob',
  uri: 'https://remote.example/users/bob',
};

export const me: CredentialAccount = {
  ...localAccount,
  source: {
    note: '',
    fields: [],
    privacy: 'public',
    sensitive: false,
    language: null,
    discoverable: true,
    indexable: false,
    follow_requests_count: 0,
  },
};

export const notification: Notification = {
  id: 'notification-1',
  type: 'favourite',
  created_at: new Date(NOW).toISOString(),
  account: remoteAccount,
  status: localStatus,
};

export const blueskyItem: IoriBlueskyTimelineItemBody = {
  feedItemId: 'at://did:plc:author/app.bsky.feed.post/3kabc',
  uri: 'at://did:plc:author/app.bsky.feed.post/3kabc',
  cid: 'cid',
  authorDid: 'did:plc:author',
  authorHandle: 'carol.bsky.social',
  authorDisplayName: 'キャロル',
  authorAvatar: null,
  text: 'Bluesky の本文',
  facets: [],
  embed: null,
  replyParentUri: null,
  replyParentAuthorHandle: null,
  repostedByDid: null,
  repostedByHandle: null,
  bridgyOriginalUrl: null,
  bridgedFromPostId: null,
  postedAt: NOW,
  indexedAt: NOW,
  liked: false,
  reposted: false,
  bookmarked: false,
  threadMuted: false,
  replyRootUri: null,
  isOwn: false,
};

const scope = { state: 'ok', failureKind: null, failureCode: null, lastSucceededAt: null, lastFailedAt: null };
const blueskyPeer = {
  did: 'did:plc:author',
  handle: 'carol.bsky.social',
  displayName: 'キャロル',
  avatar: null,
  chatDisabled: false,
};
const blueskyConvo: IoriBlueskyChatConvoBody = {
  id: 'convo-1',
  rev: 'rev-1',
  peers: [blueskyPeer],
  lastMessage: null,
  unreadCount: 1,
  muted: false,
  status: 'accepted',
};
const conversation = {
  key: 'key-1',
  peers: [{
    accountId: 'account-2',
    actorUri: remoteAccount.uri,
    acct: remoteAccount.acct,
    displayName: 'ボブ',
    avatar: '',
    path: '/remote-users/account-2',
  }],
  lastMessage: { text: 'こんにちは', sentAt: NOW, own: false },
  unreadCount: 1,
};
const article = {
  articleId: 'article-1',
  authorActorId: 'account-1',
  authorUserId: 'user-1',
  authorUsername: 'alice',
  rootPostId: 'post-1',
  title: '記事の題名',
  status: 'published',
  createdAt: NOW,
  publishedAt: NOW,
  unpublishedAt: null,
};

const responses: readonly (readonly [RegExp, unknown])[] = [
  [/^\/api\/v1\/accounts\/verify_credentials/, me],
  [/^\/api\/v1\/accounts\/lookup/, localAccount],
  [/^\/api\/v1\/accounts\/relationships/, [{ id: 'account-2', following: true, muting: false, blocking: false }]],
  [/^\/api\/v1\/accounts\/[^/]+\/statuses/, [localStatus]],
  [/^\/api\/v1\/accounts\/[^/]+\/(followers|following)/, [remoteAccount]],
  [/^\/api\/v1\/accounts\/account-2$/, remoteAccount],
  [/^\/api\/v1\/notifications\/unread_count/, { count: 1 }],
  [/^\/api\/v1\/notifications/, [notification]],
  [/^\/api\/v1\/markers/, {}],
  [/^\/api\/v1\/statuses\/[^/]+\/context/, { ancestors: [], descendants: [] }],
  [/^\/api\/v1\/statuses\/[^/]+$/, localStatus],
  [/^\/api\/v1\/statuses\/[^/]+\/favourite$/, { ...localStatus, favourited: true }],
  [/^\/api\/v1\/(timelines\/(home|public)|favourites|bookmarks)/, [localStatus]],
  [/^\/api\/iori\/v1\/statuses\/[^/]+\/remote-context/, { fetched: 1 }],
  [/^\/api\/iori\/v1\/statuses\/[^/]+\/interactions/, { favourited_by: [], reblogged_by: [], reactions: [] }],
  [/^\/api\/iori\/v1\/accounts\/[^/]+\/remote-statuses/, { fetched: 1 }],
  [/^\/api\/iori\/v1\/me$/, { isAdmin: true }],
  [/^\/api\/iori\/v1\/preferences/, { preferences: { defaultPostVisibility: 'public' } }],
  [/^\/api\/iori\/v1\/plugins$/, { plugins: [] }],
  [/^\/api\/iori\/v1\/admin\/plugins$/, { plugins: [], rejected: [] }],
  [/^\/api\/iori\/v1\/admin\/registration/, { mode: 'closed' }],
  [/^\/api\/iori\/v1\/admin\/invites/, { invites: [] }],
  [/^\/api\/iori\/v1\/admin\/blocked-inbox-domains/, { domains: [] }],
  [/^\/api\/iori\/v1\/relays/, { relays: [], follow: 'sent' }],
  [/^\/api\/iori\/v1\/instance-settings/, {
    siteName: 'テスト',
    siteDescription: 'サイトの説明',
    aboutText: '',
    timeZone: 'Asia/Tokyo',
    locale: 'ja',
    botPersona: '',
    aiAvailable: true,
  }],
  [/^\/api\/iori\/v1\/articles\/article-1$/, { article, thread: [post], body: undefined }],
  [/^\/api\/iori\/v1\/articles/, { articles: [article] }],
  [/^\/api\/iori\/v1\/fediverse\/conversations\/unread_count/, { unread: 1 }],
  [/^\/api\/iori\/v1\/fediverse\/conversations\/[^/]+\/messages/, {
    messages: [{ ...localStatus, visibility: 'direct' }],
    cursor: null,
    order: 'oldest_first',
  }],
  [/^\/api\/iori\/v1\/fediverse\/conversations\/[^/]+$/, { conversation, viewerAccountId: 'account-1' }],
  [/^\/api\/iori\/v1\/fediverse\/conversations$/, { conversations: [conversation], cursor: null }],
  [/^\/api\/iori\/v1\/bluesky\/status/, {
    enabled: true,
    timeline: scope,
    notifications: scope,
    login: { state: 'ok' },
  }],
  [/^\/api\/iori\/v1\/bluesky\/credential/, {
    source: 'settings',
    handle: 'carol.bsky.social',
    did: 'did:plc:author',
    chatPermitted: true,
    verifiedAt: null,
    registrable: true,
  }],
  [/^\/api\/iori\/v1\/bluesky\/account-switch/, { state: 'purging', remaining: null }],
  [/^\/api\/iori\/v1\/bluesky\/timeline/, { items: [blueskyItem], cursor: null, nextBefore: null, nextBeforeId: null }],
  [
    /^\/api\/iori\/v1\/bluesky\/thread/,
    {
      ancestors: [],
      post: blueskyItem,
      replies: [],
    } satisfies IoriBlueskyThreadResponse,
  ],
  [/^\/api\/iori\/v1\/bluesky\/profiles\/[^/]+\/feed/, { items: [blueskyItem], cursor: null, unavailable: null }],
  [/^\/api\/iori\/v1\/bluesky\/profiles\/[^/]+$/, {
    ...blueskyPeer,
    description: '',
    banner: null,
    followersCount: 1,
    followsCount: 1,
    postsCount: 1,
    followUri: null,
    followedBy: false,
    isSelf: false,
  }],
  [/^\/api\/iori\/v1\/bluesky\/profile$/, { ...blueskyPeer, description: '', banner: null, cid: null }],
  [/^\/api\/iori\/v1\/bluesky\/moderation/, { muted: false, blockUri: null }],
  [/^\/api\/iori\/v1\/bluesky\/feeds$/, {
    feeds: [{
      uri: 'at://did:plc:author/app.bsky.feed.generator/one',
      kind: 'feed',
      pinned: true,
      displayName: 'お気に入りのフィード',
    }],
  }],
  [/^\/api\/iori\/v1\/bluesky\/feeds\/resolve/, { uri: 'at://did:plc:author/app.bsky.feed.generator/two' }],
  [/^\/api\/iori\/v1\/bluesky\/feeds\/posts/, { items: [blueskyItem], cursor: null }],
  [/^\/api\/iori\/v1\/bluesky\/chat\/unread_count/, { unread: 1, requests: 0 }],
  [/^\/api\/iori\/v1\/bluesky\/chat\/convos\/[^/]+\/messages/, {
    messages: [{
      kind: 'message',
      id: 'message-1',
      text: 'Bluesky の会話',
      facets: [],
      hasEmbed: false,
      sharedPost: null,
      reactions: [],
      senderDid: 'did:plc:author',
      sentAt: NOW,
    }],
    cursor: null,
    order: 'oldest_first',
  }],
  [/^\/api\/iori\/v1\/bluesky\/chat\/convos\/[^/]+/, { convo: blueskyConvo }],
  [/^\/api\/iori\/v1\/bluesky\/chat\/convos$/, { convos: [blueskyConvo], cursor: null }],
];

/** 画面が読む API の代役。表にないパスには 404 を返す。overrides は表より先に見る */
export const respondToScreen = (
  input: RequestInfo | URL,
  overrides: readonly (readonly [RegExp, unknown])[] = [],
): Response => {
  const { pathname } = new URL(input instanceof Request ? input.url : String(input), 'https://iori.test');
  const found = [...overrides, ...responses].find(([pattern]) => pattern.test(pathname));
  return found === undefined
    ? Response.json({ error: 'Record not found' }, { status: 404 })
    : Response.json(found[1]);
};
