import { type PropsWithChildren, useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { Account, Status } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { openFediverseConversation } from '../api/fediverseConversationClient.ts';
import {
  block,
  failureMessage,
  fetchAccount,
  fetchAccountStatuses,
  fetchRelationshipOrSignedOut,
  fetchRemoteFollows,
  fetchRemoteStatuses,
  follow,
  isMastodonApiError,
  isNotFoundError,
  mute,
  type Page,
  type RemoteFollowListKind,
  report,
  SIGNED_OUT_RELATIONSHIP,
  unblock,
  unfollow,
  unmute,
} from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { profileHeaderUrl } from '../api/profileHeader.ts';
import { isLocalAccount } from '../api/status.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import { CustomEmojiText } from '../components/CustomEmojiText.tsx';
import { FediverseAccountRow } from '../components/FediverseAccountRow.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { FollowToggleButton } from '../components/FollowToggleButton.tsx';
import { KnownProfilePlaceholder } from '../components/KnownProfilePlaceholder.tsx';
import { MessageButton } from '../components/MessageButton.tsx';
import { NewItemsPill } from '../components/NewItemsPill.tsx';
import { EmptyText, Notice } from '../components/Notice.tsx';
import { PagedList } from '../components/PagedList.tsx';
import { PostMenu, type PostMenuItem } from '../components/PostMenu.tsx';
import { PostView } from '../components/PostView.tsx';
import { ProfileHeader } from '../components/ProfileHeader.tsx';
import type { ReportCategory } from '../components/ReportModal.tsx';
import { ReportModal } from '../components/ReportModal.tsx';
import { statusActionProps, type StatusActions } from '../components/statusActionProps.ts';
import { postContentClass, primaryButtonClass } from '../components/styles.ts';
import { TabList } from '../components/Tabs.tsx';
import { showToast } from '../components/toast.ts';
import { fediverseChatPath, fediverseErrorMessageOf } from '../hooks/fediverseConversation.ts';
import type { AccountRelation, PostChange } from '../hooks/postChange.ts';
import { ProfilePosts, savedProfileKind } from '../hooks/profilePosts.ts';
import type { RefreshedList } from '../hooks/refreshedList.ts';
import { scrollToTop, useIsAtTop, useShowAtTop } from '../hooks/scrollTop.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { useReplyDialog, type UseReplyDialogReturn } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { knownContent } from '../router/knownContent.ts';
import { postChangeLog, publishPostChange } from '../router/postChanges.ts';
import type { ScreenProps } from '../router/screen.ts';
import { replaceScreenUrl } from '../router/screenUrl.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenPop } from '../router/useScreenPop.ts';
import { useScreenState } from '../router/useScreenState.ts';
import {
  isRemoteFollowListTab,
  type RemoteUserTab,
  remoteUserTabOfSearch,
  withRemoteUserTab,
} from './remoteUserTab.ts';

type Props = Readonly<{
  account: Account;
  statuses: readonly Status[];
  newStatuses?: readonly Status[];
  isFollowing: boolean;
  isMuted: boolean;
  isBlocked: boolean;
  isLoggedIn: boolean;
  actions?: StatusActions;
  reply?: UseReplyDialogReturn;
  onFollow: () => Promise<void>;
  onUnfollow: () => Promise<void>;
  onMute: () => Promise<void>;
  onUnmute: () => Promise<void>;
  onReportOpen: () => void;
  onReportClose: () => void;
  onReportSubmit: (input: { category: ReportCategory; comment: string }) => void;
  onBlock: () => Promise<void>;
  onUnblock: () => Promise<void>;
  isMuting: boolean;
  isBlocking: boolean;
  isTogglingFollow: boolean;
  isLoadingRemoteStatuses: boolean;
  isReportOpen: boolean;
  isReporting: boolean;
  isReported: boolean;
  reportError?: string;
  onMessage?: () => Promise<void>;
  isOpeningMessage?: boolean;
  messageError?: string;
  tab?: RemoteUserTab;
  onSelectTab?: (tab: RemoteUserTab) => void;
}>;

const REMOTE_USER_TABS: ReadonlyArray<Readonly<{ id: RemoteUserTab; label: string }>> = [
  { id: 'posts', label: '投稿' },
  { id: 'following', label: 'フォロー' },
  { id: 'followers', label: 'フォロワー' },
];

const FOLLOW_LIST_HEADINGS: Readonly<Record<RemoteFollowListKind, string>> = {
  following: 'フォロー',
  followers: 'フォロワー',
};

export const RemoteUserPage = ({
  account,
  statuses,
  newStatuses = [],
  isFollowing,
  isMuted,
  isBlocked,
  isLoggedIn,
  actions,
  reply,
  onFollow,
  onUnfollow,
  onMute,
  onUnmute,
  onReportOpen,
  onReportClose,
  onReportSubmit,
  onBlock,
  onUnblock,
  isMuting,
  isBlocking,
  isTogglingFollow,
  isLoadingRemoteStatuses,
  isReportOpen,
  isReporting,
  isReported,
  reportError,
  onMessage,
  isOpeningMessage,
  messageError,
  tab = 'posts',
  onSelectTab,
  children,
}: PropsWithChildren<Props>) => {
  const handle = account.acct;
  const hasDisplayName = account.display_name.trim() !== '';
  const displayName = hasDisplayName ? account.display_name : account.username;

  const logoUrl = safeUrl(account.avatar);
  const headerUrl = profileHeaderUrl(account.header);
  const profileUrl = safeUrl(account.url);
  const menuItems: readonly PostMenuItem[] = [
    ...(isLoggedIn
      ? [
        {
          key: 'mute',
          label: isMuted ? 'ミュート解除' : 'ミュート',
          kind: 'action',
          onSelect: () => isMuting ? undefined : isMuted ? onUnmute() : onMute(),
        } as const,
        {
          key: 'block',
          label: isBlocked ? 'ブロック解除' : 'ブロック',
          kind: 'action',
          danger: !isBlocked,
          onSelect: () => isBlocking ? undefined : isBlocked ? onUnblock() : onBlock(),
        } as const,
        { key: 'report', label: '通報', kind: 'action', danger: true, onSelect: onReportOpen } as const,
      ]
      : []),
    ...(profileUrl
      ? [{ key: 'open-original', label: '元のプロフィールを表示', kind: 'link', href: profileUrl } as const]
      : []),
  ];

  return (
    <>
      <ProfileHeader
        bannerUrl={headerUrl === undefined || headerUrl === '' ? undefined : headerUrl}
        avatarUrl={logoUrl === undefined || logoUrl === '' ? undefined : logoUrl}
        initial={displayName.charAt(0).toUpperCase()}
        name={<CustomEmojiText text={displayName} emojis={account.emojis} />}
        handle={`@${handle}`}
        marks={(account.bot || account.locked || isMuted || isBlocked) && (
          <p class='flex flex-wrap gap-2 text-xs text-muted'>
            {account.bot && <span>bot</span>}
            {account.locked && <span>承認制</span>}
            {isMuted && <span class='font-bold text-danger'>ミュート中</span>}
            {isBlocked && <span class='font-bold text-danger'>ブロック中</span>}
          </p>
        )}
        actions={
          <>
            <PostMenu items={menuItems} />
            {isLoggedIn
              ? (
                <>
                  {onMessage !== undefined && (
                    <MessageButton
                      disabled={isOpeningMessage === true}
                      onClick={onMessage}
                    />
                  )}
                  <FollowToggleButton
                    following={isFollowing}
                    disabled={isTogglingFollow}
                    onClick={isFollowing ? onUnfollow : onFollow}
                  />
                </>
              )
              : <a href='/sign-in' class={primaryButtonClass}>ログインしてフォロー</a>}
          </>
        }
      >
        {account.note !== '' && (
          <div
            data-testid='remote-user-note'
            class={postContentClass}
            dangerouslySetInnerHTML={{ __html: account.note }}
          />
        )}

        {account.fields.length > 0 && (
          <table class='w-full table-fixed text-sm'>
            <tbody>
              {account.fields.map((field) => (
                <tr>
                  <th
                    scope='row'
                    class='w-1/3 py-1 pr-4 text-left align-top font-bold text-muted [overflow-wrap:anywhere]'
                  >
                    <CustomEmojiText text={field.name} emojis={account.emojis} />
                  </th>
                  <td
                    class='py-1 align-top text-ink [&_a]:text-accent hover:[&_a]:underline [overflow-wrap:anywhere] [&_.invisible]:visible'
                    dangerouslySetInnerHTML={{ __html: field.value }}
                  />
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {isReported && <p role='status' class='text-sm text-ink'>通報しました</p>}
        {messageError !== undefined && <Notice tone='error'>{messageError}</Notice>}
      </ProfileHeader>

      {isLoggedIn && onSelectTab !== undefined && (
        <TabList
          idPrefix='remote-user'
          label='表示する内容'
          tabs={REMOTE_USER_TABS}
          selected={tab}
          onSelect={onSelectTab}
        />
      )}

      {isRemoteFollowListTab(tab)
        ? <section aria-label={FOLLOW_LIST_HEADINGS[tab]}>{children}</section>
        : (
          <section aria-label='投稿'>
            <NewItemsPill
              count={newStatuses.length}
              unit='投稿'
              authors={newStatuses.map((status) => status.account)}
              onShow={scrollToTop}
            />
            {reply !== undefined && <FediverseReplyModal dialog={reply} />}
            {statuses.length === 0 ? <EmptyText>投稿はまだありません</EmptyText> : (
              statuses.map((status) => (
                <PostView
                  key={status.id}
                  status={status}
                  isLoggedIn={isLoggedIn}
                  {...statusActionProps(isLoggedIn ? actions : undefined)}
                  onReply={isLoggedIn ? reply?.openReplyDialog : undefined}
                />
              ))
            )}
            {isLoadingRemoteStatuses && (
              <p role='status' class='py-4 text-center text-sm text-muted'>
                相手のサーバーから過去の投稿を読み込んでいます
              </p>
            )}
          </section>
        )}

      <ReportModal
        targetLabel={`@${handle}`}
        isOpen={isReportOpen}
        isSubmitting={isReporting}
        error={reportError}
        onSubmit={onReportSubmit}
        onClose={onReportClose}
      />
    </>
  );
};

const FOLLOW_LIST_EMPTY_MESSAGES: Readonly<Record<RemoteFollowListKind, string>> = {
  following: '表示できるフォローはありません。相手のサーバーが一覧を公開していないこともあります',
  followers: '表示できるフォロワーはいません。相手のサーバーが一覧を公開していないこともあります',
};

const accountKey = (account: Account): string => account.id;

export const remoteFollowListFailureMessage = (error: unknown, position: 'first' | 'more'): string => {
  const base = position === 'first' ? '一覧を読み込めませんでした' : '続きを読み込めませんでした';
  return isMastodonApiError(error) ? `${base}: ${error.message}` : base;
};

export const RemoteUserFollowList = (
  { accountId, kind }: Readonly<{ accountId: string; kind: RemoteFollowListKind }>,
) => {
  const load = useCallback(async (cursor?: string) => {
    const page = await fetchRemoteFollows(accountId, kind, cursor);
    return { items: page.accounts, cursor: page.next_cursor };
  }, [accountId, kind]);
  return (
    <PagedList
      saveAs={`user:${kind}`}
      load={load}
      keyOf={accountKey}
      failureMessage={remoteFollowListFailureMessage}
      emptyMessage={FOLLOW_LIST_EMPTY_MESSAGES[kind]}
      renderItem={(account: Account) => <FediverseAccountRow key={account.id} account={account} />}
    />
  );
};

type RemoteUserData = Readonly<{
  account: Account;
  posts: RefreshedList<Status>;
  isFollowing: boolean;
  isMuted: boolean;
  isBlocked: boolean;
  isLoggedIn: boolean;
  /** 相手のサーバーからの取り込みを終えたか */
  hasRemoteStatuses: boolean;
}>;

const changeProfile = (data: RemoteUserData, change: PostChange): RemoteUserData =>
  change.kind === 'accountRelationChanged' && change.accountId === data.account.id
    ? { ...data, ...change.relation }
    : ProfilePosts.changePosts(data, change);

const withRemoteStatuses = (data: RemoteUserData, page: Page<Status>, isAtTop: boolean): RemoteUserData =>
  ProfilePosts.refresh(
    ProfilePosts.resumeFromEnd(data),
    { ...data, posts: ProfilePosts.of(page), hasRemoteStatuses: true },
    isAtTop,
  );

const profileKind = savedProfileKind(changeProfile);

const REPORTED_NOTICE_MS = 4000;

const actorIdOfPath = (pathname: string): string | undefined => {
  const pathParts = pathname.split('/');
  const actorIdIndex = pathParts.indexOf('remote-users') + 1;
  return pathParts[actorIdIndex];
};

export const RemoteUserScreen = ({ pathname }: ScreenProps) => {
  useListShortcuts('posts');
  const navigation = useScreenNavigation();
  const isFetchingMoreRef = useRef(false);
  const [isMuting, setIsMuting] = useState(false);
  const [isBlocking, setIsBlocking] = useState(false);
  const [isTogglingFollow, setIsTogglingFollow] = useState(false);
  const [isLoadingRemoteStatuses, setIsLoadingRemoteStatuses] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [isReported, setIsReported] = useState(false);
  const [reportError, setReportError] = useState<string | undefined>(undefined);
  const [isOpeningMessage, setIsOpeningMessage] = useState(false);
  const [messageError, setMessageError] = useState<string | undefined>(undefined);
  const isOpeningMessageRef = useRef(false);
  const [data, setData] = useScreenState<RemoteUserData | null>('user:profile', () => null, profileKind);
  const [hadData] = useState(data !== null);
  const [known] = useState(() => knownContent.profile(pathname));
  const [error, setError] = useState<string | undefined>(undefined);
  const isAtTop = useIsAtTop();
  const [tab, setTab] = useState<RemoteUserTab>(() => remoteUserTabOfSearch(window.location.search));

  const selectTab = useCallback((next: RemoteUserTab) => {
    setTab(next);
    replaceScreenUrl(
      `${window.location.pathname}${withRemoteUserTab(window.location.search, next)}${window.location.hash}`,
    );
  }, []);

  useScreenPop(() => setTab(remoteUserTabOfSearch(window.location.search)));

  useEffect(() => {
    const actorId = actorIdOfPath(pathname);
    if (!actorId) return;
    const loadRemoteStatuses = async () => {
      setIsLoadingRemoteStatuses(true);
      try {
        const remote = await fetchRemoteStatuses(actorId);
        if (remote.fetched === 0) {
          setData((prev) => prev && { ...prev, hasRemoteStatuses: true });
          return;
        }
        const startedAt = Date.now();
        const page = await fetchAccountStatuses(actorId, { excludeReblogs: true });
        setData((prev) =>
          prev && postChangeLog.replay(withRemoteStatuses(prev, page, isAtTop()), startedAt, changeProfile)
        );
      } catch (error) {
        console.error('Failed to load the remote statuses:', error);
      } finally {
        setIsLoadingRemoteStatuses(false);
      }
    };
    const hasRemoteStatuses = data?.hasRemoteStatuses === true;
    const fetchFirstPage = async () => {
      const startedAt = Date.now();
      try {
        const [account, page, relationship] = await Promise.all([
          fetchAccount(actorId),
          fetchAccountStatuses(actorId, { excludeReblogs: true }),
          readIsLoggedIn(document) ? fetchRelationshipOrSignedOut(actorId) : SIGNED_OUT_RELATIONSHIP,
        ]);
        if (isLocalAccount(account)) {
          navigation.replace(`/users/${encodeURIComponent(account.username)}`);
          return;
        }
        const latest = postChangeLog.replay<RemoteUserData>(
          { account, posts: ProfilePosts.of(page), ...relationship, hasRemoteStatuses },
          startedAt,
          changeProfile,
        );
        setData((prev) => ProfilePosts.refresh(prev, latest, isAtTop()));
        if (relationship.isLoggedIn && !hasRemoteStatuses) void loadRemoteStatuses();
      } catch (error) {
        if (isNotFoundError(error)) {
          setData(null);
          setError('このアカウントは見つかりません');
        } else if (!hadData) setError(error instanceof Error ? error.message : String(error));
      }
    };
    fetchFirstPage();
  }, []);

  useEffect(() => {
    if (!isReported) return;
    const timer = setTimeout(() => setIsReported(false), REPORTED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [isReported]);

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

  const isShowingPosts = !(data?.isLoggedIn === true && isRemoteFollowListTab(tab));
  useInfiniteScroll({ nextCursor: isShowingPosts ? data?.posts.cursor : undefined, onLoadMore: loadMore });
  useShowAtTop(
    isShowingPosts && data?.posts.held !== undefined,
    useCallback(() => setData((prev) => prev === null ? prev : ProfilePosts.showHeld(prev)), []),
  );

  const actions = useStatusListActions();
  const reply = useReplyDialog();

  const changeRelation = (relation: Partial<AccountRelation>) => {
    if (accountId !== undefined) publishPostChange({ kind: 'accountRelationChanged', accountId, relation });
  };

  const handleFollow = async () => {
    if (data === null) return;
    setIsTogglingFollow(true);
    try {
      const relationship = await follow(data.account.id);
      changeRelation({ isFollowing: relationship.following });
    } catch (error) {
      console.error('Failed to follow:', error);
      showToast(failureMessage('フォロー', error), 'error');
    } finally {
      setIsTogglingFollow(false);
    }
  };

  const handleUnfollow = async () => {
    if (data === null) return;
    setIsTogglingFollow(true);
    try {
      const relationship = await unfollow(data.account.id);
      changeRelation({ isFollowing: relationship.following });
    } catch (error) {
      console.error('Failed to unfollow:', error);
      showToast(failureMessage('フォロー解除', error), 'error');
    } finally {
      setIsTogglingFollow(false);
    }
  };

  const handleMute = async () => {
    if (data === null) return;
    setIsMuting(true);
    try {
      const relationship = await mute(data.account.id);
      publishPostChange({ kind: 'accountHidden', accountId: data.account.id, by: 'mute' });
      changeRelation({ isMuted: relationship.muting });
    } catch (error) {
      console.error('Failed to mute:', error);
      showToast(failureMessage('ミュート', error), 'error');
    } finally {
      setIsMuting(false);
    }
  };

  const handleUnmute = async () => {
    if (data === null) return;
    setIsMuting(true);
    try {
      const relationship = await unmute(data.account.id);
      publishPostChange({ kind: 'accountShown', accountId: data.account.id, by: 'mute' });
      changeRelation({ isMuted: relationship.muting });
    } catch (error) {
      console.error('Failed to unmute:', error);
      showToast(failureMessage('ミュート解除', error), 'error');
    } finally {
      setIsMuting(false);
    }
  };

  const handleReportOpen = () => {
    setReportError(undefined);
    setIsReportOpen(true);
  };

  const handleReportClose = () => {
    if (isReporting) return;
    setIsReportOpen(false);
    setReportError(undefined);
  };

  const handleReportSubmit = async ({ category, comment }: { category: ReportCategory; comment: string }) => {
    if (data === null) return;
    setIsReporting(true);
    setReportError(undefined);
    try {
      await report({
        account_id: data.account.id,
        category: category === 'offensive' ? 'violation' : category,
        comment,
      });
      setIsReportOpen(false);
      setIsReported(true);
    } catch (error) {
      console.error('Failed to report:', error);
      setReportError(failureMessage('通報', error));
    } finally {
      setIsReporting(false);
    }
  };

  const handleBlock = async () => {
    if (data === null) return;
    const confirmed = await confirmDialog({
      title: `@${data.account.acct} をブロックしますか？`,
      description: 'フォローとフォロワーの関係も解除されます',
      confirmLabel: 'ブロック',
      tone: 'danger',
    });
    if (!confirmed) return;
    setIsBlocking(true);
    try {
      const relationship = await block(data.account.id);
      publishPostChange({ kind: 'accountHidden', accountId: data.account.id, by: 'block' });
      changeRelation({ isBlocked: relationship.blocking, isFollowing: relationship.following });
    } catch (error) {
      console.error('Failed to block:', error);
      showToast(failureMessage('ブロック', error), 'error');
    } finally {
      setIsBlocking(false);
    }
  };

  const handleUnblock = async () => {
    if (data === null) return;
    setIsBlocking(true);
    try {
      const relationship = await unblock(data.account.id);
      publishPostChange({ kind: 'accountShown', accountId: data.account.id, by: 'block' });
      changeRelation({ isBlocked: relationship.blocking, isFollowing: relationship.following });
    } catch (error) {
      console.error('Failed to unblock:', error);
      showToast(failureMessage('ブロック解除', error), 'error');
    } finally {
      setIsBlocking(false);
    }
  };

  const handleMessage = async () => {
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
    return error === undefined ? <KnownProfilePlaceholder known={known} /> : <Notice tone='error'>{error}</Notice>;
  }

  return (
    <RemoteUserPage
      account={data.account}
      statuses={data.posts.items}
      newStatuses={ProfilePosts.newPosts(data)}
      isFollowing={data.isFollowing}
      isMuted={data.isMuted}
      isBlocked={data.isBlocked}
      isLoggedIn={data.isLoggedIn}
      actions={actions}
      reply={reply}
      onFollow={handleFollow}
      onUnfollow={handleUnfollow}
      onMute={handleMute}
      onUnmute={handleUnmute}
      onReportOpen={handleReportOpen}
      onReportClose={handleReportClose}
      onReportSubmit={handleReportSubmit}
      onBlock={handleBlock}
      onUnblock={handleUnblock}
      isMuting={isMuting}
      isBlocking={isBlocking}
      isTogglingFollow={isTogglingFollow}
      isLoadingRemoteStatuses={isLoadingRemoteStatuses}
      isReportOpen={isReportOpen}
      isReporting={isReporting}
      isReported={isReported}
      reportError={reportError}
      onMessage={data.isLoggedIn ? handleMessage : undefined}
      isOpeningMessage={isOpeningMessage}
      messageError={messageError}
      tab={data.isLoggedIn ? tab : 'posts'}
      onSelectTab={selectTab}
    >
      {data.isLoggedIn && isRemoteFollowListTab(tab) && (
        <RemoteUserFollowList key={`${tab}:${data.account.id}`} accountId={data.account.id} kind={tab} />
      )}
    </RemoteUserPage>
  );
};
