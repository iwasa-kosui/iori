import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { Account, Status } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { openFediverseConversation } from '../api/fediverseConversationClient.ts';
import { readSiteName } from '../api/instanceSettings.ts';
import {
  failureMessage,
  fetchAccountStatuses,
  fetchFollowers,
  fetchFollowing,
  fetchRelationshipOrSignedOut,
  fetchVerifyCredentials,
  follow,
  isNotFoundError,
  lookupAccount,
  unfollow,
} from '../api/mastodonClient.ts';
import { readMeCache } from '../api/pageCache.ts';
import { profileHeaderUrl } from '../api/profileHeader.ts';
import { accountHandle, accountHref, remoteUserPathOf } from '../api/status.ts';
import { ActorLink } from '../components/ActorLink.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { FollowToggleButton } from '../components/FollowToggleButton.tsx';
import { KnownProfilePlaceholder } from '../components/KnownProfilePlaceholder.tsx';
import { MessageButton } from '../components/MessageButton.tsx';
import { Modal } from '../components/Modal.tsx';
import { EmptyText, Notice } from '../components/Notice.tsx';
import { PostView } from '../components/PostView.tsx';
import { ProfileHeader } from '../components/ProfileHeader.tsx';
import { statusActionProps, type StatusActions } from '../components/statusActionProps.ts';
import {
  inputClass,
  postContentClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
import { showToast } from '../components/toast.ts';
import { fediverseChatPath, fediverseErrorMessageOf } from '../hooks/fediverseConversation.ts';
import type { PostChange } from '../hooks/postChange.ts';
import { ProfilePosts, savedProfileKind } from '../hooks/profilePosts.ts';
import type { RefreshedList } from '../hooks/refreshedList.ts';
import { useIsAtTop, useShowAtTop } from '../hooks/scrollTop.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { useReplyDialog, type UseReplyDialogReturn } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { knownContent, KnownProfile } from '../router/knownContent.ts';
import { postChangeLog, publishPostChange } from '../router/postChanges.ts';
import type { ScreenProps } from '../router/screen.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { ProfileViewer } from './profileViewer.ts';

const ACCOUNT_LIST_LIMIT = 80;

type Props = Readonly<{
  account: Account;
  handle: string;
  followers: readonly Account[];
  following: readonly Account[];
  statuses: readonly Status[];
  isLoggedIn: boolean;
  actions?: StatusActions;
  reply?: UseReplyDialogReturn;
  viewer: ProfileViewer;
  /** 見ている人が自分以外のアカウントを見ているときだけ渡す */
  followToggle?: FollowToggle;
  message?: MessageAction;
}>;

type FollowToggle = Readonly<{
  disabled: boolean;
  onToggle: () => unknown;
}>;

type MessageAction = Readonly<{
  disabled: boolean;
  error: string | undefined;
  onOpen: () => unknown;
}>;

export const LocalUserPage = ({
  account,
  handle,
  followers,
  following,
  statuses,
  isLoggedIn,
  actions,
  reply,
  viewer,
  followToggle,
  message,
}: Props) => {
  const logoUrl = safeUrl(account.avatar);
  const headerUrl = profileHeaderUrl(account.header);
  const displayName = account.display_name.trim() !== '' ? account.display_name : account.username;

  return (
    <>
      <div class='mb-2 flex min-h-10 items-center justify-between gap-3'>
        <a href='/' class='min-w-0 truncate py-2 text-sm font-bold text-ink hover:underline'>
          {readSiteName(document, location.hostname)}
        </a>
        <a href='/about' class={textButtonClass}>このサイトについて</a>
      </div>
      <ProfileHeader
        bannerUrl={headerUrl === undefined || headerUrl === '' ? undefined : headerUrl}
        avatarUrl={logoUrl === undefined || logoUrl === '' ? undefined : logoUrl}
        initial={displayName.charAt(0).toUpperCase()}
        name={displayName}
        handle={handle}
        actions={viewer.kind === 'self'
          ? <a href='/settings/profile' class={secondaryButtonClass}>編集</a>
          : viewer.kind === 'guest'
          ? <a href='#remote-follow' class={primaryButtonClass}>リモートフォロー</a>
          : viewer.kind === 'other' && followToggle !== undefined
          ? (
            <>
              {message !== undefined && <MessageButton disabled={message.disabled} onClick={message.onOpen} />}
              <FollowToggleButton
                following={viewer.following}
                disabled={followToggle.disabled}
                onClick={followToggle.onToggle}
              />
            </>
          )
          : undefined}
      >
        {account.note !== '' && <div class={postContentClass} dangerouslySetInnerHTML={{ __html: account.note }} />}
        <div class='flex flex-wrap items-center gap-x-4 text-sm text-muted'>
          <a href='#following' class='inline-flex min-h-10 items-center gap-1 hover:text-ink touch:min-h-11'>
            <span class='font-bold text-ink'>{account.following_count}</span>フォロー中
          </a>
          <a href='#followers' class='inline-flex min-h-10 items-center gap-1 hover:text-ink touch:min-h-11'>
            <span class='font-bold text-ink'>{account.followers_count}</span>フォロワー
          </a>
          <span class='inline-flex min-h-10 items-center gap-1 touch:min-h-11'>
            <span class='font-bold text-ink'>{account.statuses_count}</span>投稿
          </span>
        </div>
        {message?.error !== undefined && <Notice tone='error'>{message.error}</Notice>}
      </ProfileHeader>

      <Modal id='followers'>
        <h2 class='mb-3 text-lg font-bold text-ink'>フォロワー</h2>
        {followers.length > 0
          ? (
            <div class='max-h-64 space-y-1 overflow-y-auto'>
              {followers.map((follower) => <ActorLink key={follower.id} account={follower} />)}
            </div>
          )
          : <p class='text-sm text-muted'>フォロワーはいません</p>}
      </Modal>

      <Modal id='following'>
        <h2 class='mb-3 text-lg font-bold text-ink'>フォロー中</h2>
        {following.length > 0
          ? (
            <div class='max-h-64 space-y-1 overflow-y-auto'>
              {following.map((followed) => <ActorLink key={followed.id} account={followed} />)}
            </div>
          )
          : <p class='text-sm text-muted'>フォローしているアカウントはありません</p>}
      </Modal>

      <Modal id='remote-follow'>
        <h2 class='mb-4 text-lg font-bold text-ink'>リモートフォロー</h2>
        <form method='post' action={`/users/${account.username}/remote-follow`} class='space-y-3'>
          <input
            type='text'
            name='handle'
            aria-label='自分のハンドル'
            placeholder='@you@your-server.example'
            required
            class={inputClass}
          />
          <button type='submit' class={`${primaryButtonClass} w-full`}>利用中のサーバーに移動</button>
        </form>
        <p class='mt-5 text-sm text-muted'>ハンドルをコピーして、利用中のサーバーで検索することもできます。</p>
        <div class='mt-1 flex items-center gap-3'>
          <code class='min-w-0 flex-1 break-all text-sm text-ink'>{handle}</code>
          <button
            type='button'
            onClick={() =>
              navigator.clipboard.writeText(handle).then(
                () => showToast('コピーしました'),
                () => showToast('コピーできませんでした', 'error'),
              )}
            class={secondaryButtonClass}
          >
            コピー
          </button>
        </div>
      </Modal>

      <section aria-label='投稿'>
        {reply !== undefined && <FediverseReplyModal dialog={reply} />}
        {statuses.length > 0
          ? (
            statuses.map((status) => (
              <PostView
                key={status.id}
                status={status}
                isLoggedIn={isLoggedIn}
                {...statusActionProps(isLoggedIn ? actions : undefined)}
                onReply={isLoggedIn ? reply?.openReplyDialog : undefined}
              />
            ))
          )
          : <EmptyText>投稿はまだありません</EmptyText>}
      </section>
    </>
  );
};

type LocalUserData = Readonly<{
  account: Account;
  followers: readonly Account[];
  following: readonly Account[];
  posts: RefreshedList<Status>;
  viewer: ProfileViewer;
}>;

const knownProfileOf = (pathname: string): KnownProfile | undefined => {
  const me = readMeCache();
  return knownContent.profile(pathname)
    ?? (me !== undefined && accountHref(me) === pathname ? KnownProfile.ofAccount(me) : undefined);
};

const changeProfile = (data: LocalUserData, change: PostChange): LocalUserData => {
  if (change.kind !== 'accountRelationChanged' || change.accountId !== data.account.id) {
    return ProfilePosts.changePosts(data, change);
  }
  const { isFollowing } = change.relation;
  return isFollowing === undefined ? data : { ...data, viewer: ProfileViewer.following(data.viewer, isFollowing) };
};

const profileKind = savedProfileKind(changeProfile);

const usernameOfPath = (pathname: string): string | undefined => {
  const pathParts = pathname.split('/');
  const usernameIndex = pathParts.indexOf('users') + 1;
  return pathParts[usernameIndex];
};

const getIsLoggedIn = (): boolean => {
  const root = document.getElementById('root');
  return root?.dataset.isLoggedIn === 'true';
};

// 取得に失敗したときは、ボタンを出さずにページは表示する
const fetchViewer = async (accountId: string): Promise<ProfileViewer> => {
  try {
    const [me, relationship] = await Promise.all([
      fetchVerifyCredentials(),
      fetchRelationshipOrSignedOut(accountId),
    ]);
    return ProfileViewer.signedIn(me.id, accountId, relationship);
  } catch {
    return ProfileViewer.unknown;
  }
};

export const LocalUserScreen = ({ pathname }: ScreenProps) => {
  useListShortcuts('posts');
  const navigation = useScreenNavigation();
  const username = usernameOfPath(pathname);
  const [data, setData] = useScreenState<LocalUserData | null>('user:profile', () => null, profileKind);
  const [hadData] = useState(data !== null);
  const [known] = useState(() => knownProfileOf(pathname));
  const [error, setError] = useState<string | undefined>(undefined);
  const isAtTop = useIsAtTop();
  const [isLoggedIn] = useState(() => getIsLoggedIn());
  const isFetchingMoreRef = useRef(false);
  const [isTogglingFollow, setIsTogglingFollow] = useState(false);
  const [isOpeningMessage, setIsOpeningMessage] = useState(false);
  const [messageError, setMessageError] = useState<string | undefined>(undefined);
  const isOpeningMessageRef = useRef(false);

  useEffect(() => {
    if (!username) return;
    const fetchFirstPage = async () => {
      const startedAt = Date.now();
      try {
        const account = await lookupAccount(username);
        const remotePath = remoteUserPathOf(account);
        if (remotePath !== undefined) {
          navigation.replace(remotePath);
          return;
        }
        const [page, followers, following, viewer] = await Promise.all([
          fetchAccountStatuses(account.id, { excludeReblogs: true }),
          fetchFollowers(account.id, { limit: ACCOUNT_LIST_LIMIT }),
          fetchFollowing(account.id, { limit: ACCOUNT_LIST_LIMIT }),
          isLoggedIn ? fetchViewer(account.id) : Promise.resolve(ProfileViewer.guest),
        ]);
        const latest = postChangeLog.replay<LocalUserData>(
          { account, followers: followers.items, following: following.items, posts: ProfilePosts.of(page), viewer },
          startedAt,
          changeProfile,
        );
        setData((prev) => ProfilePosts.refresh(prev, latest, isAtTop()));
      } catch (error) {
        if (isNotFoundError(error)) {
          setData(null);
          setError(`ユーザー「${username}」は見つかりません`);
        } else if (!hadData) setError(error instanceof Error ? error.message : String(error));
      }
    };
    fetchFirstPage();
  }, []);

  const accountId = data?.account.id;

  const loadMore = useCallback(async (maxId: string) => {
    if (accountId === undefined || isFetchingMoreRef.current) return;
    isFetchingMoreRef.current = true;
    try {
      const page = await fetchAccountStatuses(accountId, { maxId, excludeReblogs: true });
      setData((prev) => prev === null ? prev : ProfilePosts.append(prev, page, maxId));
    } catch (error) {
      console.error('Failed to load more posts:', error);
    } finally {
      isFetchingMoreRef.current = false;
    }
  }, [accountId]);

  useInfiniteScroll({ nextCursor: data?.posts.cursor, onLoadMore: loadMore });
  useShowAtTop(
    data?.posts.held !== undefined,
    useCallback(() => setData((prev) => prev === null ? prev : ProfilePosts.showHeld(prev)), []),
  );

  const actions = useStatusListActions();
  const reply = useReplyDialog();

  const toggleFollow = async () => {
    if (data === null || data.viewer.kind !== 'other') return;
    const isFollowing = data.viewer.following;
    const action = isFollowing ? 'フォロー解除' : 'フォロー';
    setIsTogglingFollow(true);
    try {
      const relationship = await (isFollowing ? unfollow : follow)(data.account.id);
      publishPostChange({
        kind: 'accountRelationChanged',
        accountId: data.account.id,
        relation: { isFollowing: relationship.following },
      });
    } catch (error) {
      console.error(`Failed to ${action}:`, error);
      showToast(failureMessage(action, error), 'error');
    } finally {
      setIsTogglingFollow(false);
    }
  };

  const openMessage = async () => {
    if (data === null || isOpeningMessageRef.current) return;
    isOpeningMessageRef.current = true;
    setIsOpeningMessage(true);
    setMessageError(undefined);
    try {
      const { key } = await openFediverseConversation(data.account.uri);
      navigation.assign(fediverseChatPath(key));
    } catch (error) {
      console.error('Failed to open the Fediverse conversation:', error);
      setMessageError(fediverseErrorMessageOf(error));
      isOpeningMessageRef.current = false;
      setIsOpeningMessage(false);
    }
  };

  if (data === null) {
    return error === undefined
      ? <KnownProfilePlaceholder known={known} withSiteRow />
      : <Notice tone='error'>{error}</Notice>;
  }

  return (
    <LocalUserPage
      account={data.account}
      handle={`@${accountHandle(data.account)}`}
      followers={data.followers}
      following={data.following}
      statuses={data.posts.items}
      isLoggedIn={isLoggedIn}
      actions={actions}
      reply={reply}
      viewer={data.viewer}
      followToggle={data.viewer.kind === 'other'
        ? { disabled: isTogglingFollow, onToggle: toggleFollow }
        : undefined}
      message={data.viewer.kind === 'other'
        ? { disabled: isOpeningMessage, error: messageError, onOpen: openMessage }
        : undefined}
    />
  );
};
