import { type PropsWithChildren, useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type {
  IoriBlueskyActorBody,
  IoriBlueskyTimelineItemBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyProfileUrlOfActor } from '../../helper/blueskyUrl.ts';
import { openBlueskyChatConvo } from '../api/blueskyChatClient.ts';
import {
  blueskyActorFeedsFailureMessage,
  blueskyActorListsFailureMessage,
  type BlueskySavedFeedView,
  fetchBlueskyActorFeeds,
  fetchBlueskyActorLists,
} from '../api/blueskyFeedClient.ts';
import { blueskyActorPagePath } from '../api/blueskyLinks.ts';
import {
  blockBlueskyActor,
  blueskyModerationFailureMessage,
  fetchBlueskyModeration,
  muteBlueskyActor,
  reportBlueskyActor,
  unblockBlueskyActor,
  unmuteBlueskyActor,
} from '../api/blueskyModerationClient.ts';
import {
  blueskyActorOfPath,
  blueskyFeedNoticeMessage,
  blueskyFollowFailureMessage,
  blueskyFollowListFailureMessage,
  type BlueskyProfile,
  blueskyProfileLoadFailureMessage,
  fetchBlueskyAuthorFeed,
  fetchBlueskyFollowers,
  fetchBlueskyFollows,
  fetchBlueskyProfile,
  followBlueskyActor,
  unfollowBlueskyActor,
} from '../api/blueskyProfileClient.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import { BlueskyFeedRow } from '../components/BlueskyFeedRow.tsx';
import { BlueskyFollowListRow } from '../components/BlueskyFollowListRow.tsx';
import { blueskyItemActionProps, type BlueskyPostActions } from '../components/blueskyPostActions.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from '../components/BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from '../components/BlueskyReportPostModal.tsx';
import { BlueskyTimelineItemView } from '../components/BlueskyTimelineItemView.tsx';
import { FollowToggleButton } from '../components/FollowToggleButton.tsx';
import { MessageButton } from '../components/MessageButton.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PagedList } from '../components/PagedList.tsx';
import { ProfilePlaceholder } from '../components/Placeholder.tsx';
import { PostMenu, type PostMenuItem } from '../components/PostMenu.tsx';
import { ProfileHeader } from '../components/ProfileHeader.tsx';
import { type ReportCategory, ReportModal } from '../components/ReportModal.tsx';
import { secondaryButtonClass } from '../components/styles.ts';
import { TabList } from '../components/Tabs.tsx';
import { showToast } from '../components/toast.ts';
import { appendUniqueBy } from '../hooks/appendUnique.ts';
import { chatConvoPath, chatErrorMessageOf } from '../hooks/blueskyChat.ts';
import type { BlueskyItemsUpdater } from '../hooks/optimisticBlueskyLike.ts';
import type { BlueskyModerationChange } from '../hooks/useBlueskyAuthorModeration.ts';
import { useBlueskyQuoteDialog } from '../hooks/useBlueskyQuoteDialog.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { publishPostChange } from '../router/postChanges.ts';
import type { ScreenProps } from '../router/screen.ts';
import { replaceScreenUrl } from '../router/screenUrl.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import {
  cachedFeedOf,
  emptyFeedCache,
  type FeedCache,
  shouldFetchFeed,
  withCachedFeed,
  withCachedFeedItems,
  withoutCachedFeed,
  withUpdatedCachedFeed,
} from './blueskyProfileFeed.ts';
import {
  authorFeedFilterOfTab,
  type BlueskyFollowListKind,
  type BlueskyProfileTab,
  isBlueskyFollowListTab,
  profileTabOfSearch,
  withProfileTab,
} from './blueskyProfileTab.ts';

export type BlueskyModerationView = Readonly<{ muted: boolean; blockUri: string | null }>;

export type { BlueskyProfileTab };

const PROFILE_TABS: readonly Readonly<{ tab: BlueskyProfileTab; label: string }>[] = [
  { tab: 'posts', label: '投稿' },
  { tab: 'replies', label: '返信' },
  { tab: 'media', label: 'メディア' },
  { tab: 'videos', label: '動画' },
  { tab: 'feeds', label: 'フィード' },
  { tab: 'lists', label: 'リスト' },
];

type Props = Readonly<{
  profile: BlueskyProfile;
  items: readonly IoriBlueskyTimelineItemBody[];
  feedNotice: string | null;
  isFeedLoading: boolean;
  isFollowing: boolean;
  isTogglingFollow: boolean;
  moderation: BlueskyModerationView | null;
  isTogglingMute: boolean;
  isTogglingBlock: boolean;
  isOpeningMessage: boolean;
  messageError: string | null;
  onFollow: () => Promise<void>;
  onUnfollow: () => Promise<void>;
  onMute: () => Promise<void>;
  onUnmute: () => Promise<void>;
  onBlock: () => Promise<void>;
  onUnblock: () => Promise<void>;
  onReport: () => void;
  onMessage: () => Promise<void>;
  actions?: BlueskyPostActions;
  tab?: BlueskyProfileTab;
  onSelectTab?: (tab: BlueskyProfileTab) => void;
}>;

type CountButtonProps = Readonly<{ selected: boolean; onClick: () => void }>;

const CountButton = ({ selected, onClick, children }: PropsWithChildren<CountButtonProps>) => (
  <button
    type='button'
    aria-pressed={selected}
    onClick={onClick}
    class={`min-h-10 touch:min-h-11 ${selected ? 'font-bold text-ink underline' : 'hover:text-ink'}`}
  >
    {children}
  </button>
);

const POST_TAB_TEXTS: Readonly<Partial<Record<BlueskyProfileTab, Readonly<{ heading: string; empty: string }>>>> = {
  posts: { heading: '投稿', empty: '投稿はまだありません' },
  replies: { heading: '返信', empty: '返信はまだありません' },
  media: { heading: 'メディア', empty: 'メディアのある投稿はまだありません' },
  videos: { heading: '動画', empty: '動画はまだありません' },
};

const FOLLOW_LIST_HEADINGS: Readonly<Record<BlueskyFollowListKind, string>> = {
  follows: 'フォロー',
  followers: 'フォロワー',
};

export const BlueskyProfilePage = (
  {
    profile,
    items,
    feedNotice,
    isFeedLoading,
    isFollowing,
    isTogglingFollow,
    moderation,
    isTogglingMute,
    isTogglingBlock,
    isOpeningMessage,
    messageError,
    onFollow,
    onUnfollow,
    onMute,
    onUnmute,
    onBlock,
    onUnblock,
    onReport,
    onMessage,
    actions,
    tab = 'posts',
    onSelectTab,
    children,
  }: PropsWithChildren<Props>,
) => {
  const displayName = profile.displayName ?? profile.handle;
  const profileUrl = blueskyProfileUrlOfActor(profile.did);
  const postTexts = authorFeedFilterOfTab(tab) === undefined ? undefined : POST_TAB_TEXTS[tab];
  const menuItems: readonly PostMenuItem[] = [
    ...(moderation === null
      ? []
      : [
        {
          key: 'mute',
          label: moderation.muted ? 'ミュート解除' : 'ミュート',
          kind: 'action',
          onSelect: () => isTogglingMute ? undefined : moderation.muted ? onUnmute() : onMute(),
        } as const,
        {
          key: 'block',
          label: moderation.blockUri !== null ? 'ブロック解除' : 'ブロック',
          kind: 'action',
          danger: moderation.blockUri === null,
          onSelect: () => isTogglingBlock ? undefined : moderation.blockUri !== null ? onUnblock() : onBlock(),
        } as const,
        { key: 'report', label: '通報', kind: 'action', danger: true, onSelect: onReport } as const,
      ]),
    ...(profileUrl === undefined
      ? []
      : [{ key: 'open-bluesky', label: 'Bluesky で開く', kind: 'link', href: profileUrl } as const]),
  ];

  return (
    <>
      <ProfileHeader
        bannerUrl={profile.banner ?? undefined}
        avatarUrl={profile.avatar ?? undefined}
        initial={displayName.charAt(0).toUpperCase()}
        name={displayName}
        handle={`@${profile.handle}`}
        marks={(profile.followedBy || moderation?.muted === true || (moderation?.blockUri ?? null) !== null) && (
          <p class='flex flex-wrap gap-2 text-xs text-muted'>
            {profile.followedBy && <span>フォローされています</span>}
            {moderation?.muted === true && <span class='font-bold text-danger'>ミュート中</span>}
            {(moderation?.blockUri ?? null) !== null && <span class='font-bold text-danger'>ブロック中</span>}
          </p>
        )}
        actions={
          <>
            <PostMenu items={menuItems} />
            {!profile.isSelf && (
              <>
                <MessageButton disabled={isOpeningMessage} onClick={onMessage} />
                <FollowToggleButton
                  following={isFollowing}
                  disabled={isTogglingFollow}
                  onClick={isFollowing ? onUnfollow : onFollow}
                />
              </>
            )}
            {profile.isSelf && <a href='/settings/profile?tab=bluesky' class={secondaryButtonClass}>編集</a>}
          </>
        }
      >
        {profile.description !== null && (
          <p
            data-testid='bluesky-profile-description'
            class='whitespace-pre-wrap break-words text-ink'
          >
            {profile.description}
          </p>
        )}

        <p class='flex flex-wrap items-center gap-x-4 text-sm text-muted'>
          <CountButton selected={tab === 'follows'} onClick={() => onSelectTab?.('follows')}>
            <span class='font-bold text-ink'>{profile.followsCount}</span> フォロー中
          </CountButton>
          <CountButton selected={tab === 'followers'} onClick={() => onSelectTab?.('followers')}>
            <span class='font-bold text-ink'>{profile.followersCount}</span> フォロワー
          </CountButton>
          <span>
            <span class='font-bold text-ink'>{profile.postsCount}</span> 投稿
          </span>
        </p>
        {messageError !== null && <Notice tone='error'>{messageError}</Notice>}
      </ProfileHeader>

      {onSelectTab !== undefined && (
        <TabList
          idPrefix='bluesky-profile'
          label='表示する内容'
          tabs={PROFILE_TABS.map((entry) => ({ id: entry.tab, label: entry.label }))}
          selected={tab}
          onSelect={onSelectTab}
        />
      )}

      {postTexts !== undefined
        ? (
          <section aria-label={postTexts.heading}>
            {isFeedLoading
              ? <Loading />
              : feedNotice !== null
              ? <EmptyText>{feedNotice}</EmptyText>
              : items.length === 0
              ? <EmptyText>{postTexts.empty}</EmptyText>
              : items.map((item) => (
                <BlueskyTimelineItemView
                  key={item.feedItemId}
                  item={item}
                  {...blueskyItemActionProps(actions)}
                />
              ))}
          </section>
        )
        : (
          <section aria-label={isBlueskyFollowListTab(tab) ? FOLLOW_LIST_HEADINGS[tab] : undefined}>
            {children}
          </section>
        )}
    </>
  );
};

const feedKey = (feed: BlueskySavedFeedView): string => feed.uri;

export const BlueskyProfileCollection = (
  { actor, kind }: Readonly<{ actor: string; kind: 'feeds' | 'lists' }>,
) => {
  const load = useCallback(
    (cursor?: string) =>
      kind === 'feeds' ? fetchBlueskyActorFeeds(actor, cursor) : fetchBlueskyActorLists(actor, cursor),
    [actor, kind],
  );
  return (
    <PagedList
      load={load}
      keyOf={feedKey}
      failureMessage={kind === 'feeds' ? blueskyActorFeedsFailureMessage : blueskyActorListsFailureMessage}
      emptyMessage={kind === 'feeds' ? 'フィードはありません' : 'リストはありません'}
      renderItem={(feed: BlueskySavedFeedView) => <BlueskyFeedRow key={feed.uri} feed={feed} />}
    />
  );
};

const FOLLOW_LIST_EMPTY_MESSAGES: Readonly<Record<BlueskyFollowListKind, string>> = {
  follows: 'フォローしているアカウントはありません',
  followers: 'フォロワーはいません',
};

const actorKey = (actor: IoriBlueskyActorBody): string => actor.did;

const followsFailureMessage = (error: unknown, position: 'first' | 'more'): string =>
  blueskyFollowListFailureMessage(error, 'follows', position);

const followersFailureMessage = (error: unknown, position: 'first' | 'more'): string =>
  blueskyFollowListFailureMessage(error, 'followers', position);

export const BlueskyProfileFollowList = (
  { actor, kind }: Readonly<{ actor: string; kind: BlueskyFollowListKind }>,
) => {
  const viewerDidRef = useRef('');
  const load = useCallback(async (cursor?: string) => {
    const page = kind === 'follows'
      ? await fetchBlueskyFollows(actor, cursor)
      : await fetchBlueskyFollowers(actor, cursor);
    viewerDidRef.current = page.viewerDid;
    return { items: page.actors, cursor: page.cursor };
  }, [actor, kind]);
  return (
    <PagedList
      load={load}
      keyOf={actorKey}
      failureMessage={kind === 'follows' ? followsFailureMessage : followersFailureMessage}
      emptyMessage={FOLLOW_LIST_EMPTY_MESSAGES[kind]}
      renderItem={(item: IoriBlueskyActorBody) => (
        <BlueskyFollowListRow
          key={item.did}
          actor={item}
          href={blueskyActorPagePath(item)}
          viewerDid={viewerDidRef.current ?? ''}
        />
      )}
    />
  );
};

type ProfileData = Readonly<{
  profile: BlueskyProfile;
  followUri: string | null;
  moderation: BlueskyModerationView | null;
}>;

type FeedData = Readonly<{
  items: readonly IoriBlueskyTimelineItemBody[];
  cursor: string | undefined;
  unavailable: 'blocked' | null;
  failed: boolean;
}>;

export const BlueskyProfileScreen = ({ pathname }: ScreenProps) => {
  useListShortcuts('posts');
  const isFetchingMoreRef = useRef(false);
  const feedGenerationRef = useRef(0);
  const isTogglingFollowRef = useRef(false);
  const isOpeningMessageRef = useRef(false);
  const [isTogglingFollow, setIsTogglingFollow] = useState(false);
  const isTogglingMuteRef = useRef(false);
  const [isTogglingMute, setIsTogglingMute] = useState(false);
  const isTogglingBlockRef = useRef(false);
  const [isTogglingBlock, setIsTogglingBlock] = useState(false);
  const isReportingRef = useRef(false);
  const [isReporting, setIsReporting] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportError, setReportError] = useState<string | undefined>(undefined);
  const [isOpeningMessage, setIsOpeningMessage] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [data, setData] = useState<{ error: string } | ProfileData | null>(null);
  const [feedCache, setFeedCache] = useState<FeedCache<FeedData>>(emptyFeedCache);
  const feedCacheRef = useRef(feedCache);
  feedCacheRef.current = feedCache;
  const [tab, setTab] = useState<BlueskyProfileTab>(() => profileTabOfSearch(window.location.search));
  const actor = blueskyActorOfPath(pathname);
  const navigation = useScreenNavigation();
  const filter = authorFeedFilterOfTab(tab);
  const updateItems: BlueskyItemsUpdater = useCallback((updater) => {
    setFeedCache((prev) => withCachedFeedItems(prev, updater));
  }, []);
  const onModerated = useCallback((did: string, change: BlueskyModerationChange) => {
    setData((prev) =>
      prev === null || 'error' in prev || prev.moderation === null || prev.profile.did !== did
        ? prev
        : {
          ...prev,
          moderation: {
            muted: change.muted ?? prev.moderation.muted,
            blockUri: change.blockUri === undefined ? prev.moderation.blockUri : change.blockUri,
          },
        }
    );
  }, []);
  const profileDid = data === null || 'error' in data ? undefined : data.profile.did;
  const removeItems = useCallback((did: string) => did !== profileDid, [profileDid]);
  const { actions: uriActions, replyDialog, reportDialog, notice } = useBlueskyUriActions(updateItems, {
    onModerated,
    removeItems,
  });
  const quoteDialog = useBlueskyQuoteDialog();
  const actions: BlueskyPostActions = { ...uriActions, onQuote: quoteDialog.open };

  useEffect(() => {
    if (actor === undefined) {
      setData({ error: blueskyProfileLoadFailureMessage(undefined) });
      return;
    }
    const fetchProfile = async () => {
      try {
        const profile = await fetchBlueskyProfile(actor);
        setData({ profile, followUri: profile.followUri, moderation: null });
        try {
          const moderation = await fetchBlueskyModeration(profile.did);
          setData((prev) => prev === null || 'error' in prev ? prev : { ...prev, moderation });
        } catch (error) {
          console.error('Failed to load Bluesky moderation state:', error);
        }
      } catch (error) {
        console.error('Failed to load Bluesky profile:', error);
        setData({ error: blueskyProfileLoadFailureMessage(error) });
      }
    };
    fetchProfile();
  }, [actor]);

  useEffect(() => {
    feedGenerationRef.current = (feedGenerationRef.current ?? 0) + 1;
    isFetchingMoreRef.current = false;
    if (actor === undefined || filter === undefined) return;
    if (!shouldFetchFeed(feedCacheRef.current, actor, filter)) return;
    const generation = feedGenerationRef.current;
    setFeedCache((prev) => withoutCachedFeed(prev, actor, filter));
    const fetchFirstPage = async () => {
      try {
        const page = await fetchBlueskyAuthorFeed(actor, undefined, filter);
        if (feedGenerationRef.current !== generation) return;
        setFeedCache((prev) =>
          withCachedFeed(prev, actor, filter, {
            items: page.items,
            cursor: page.cursor ?? undefined,
            unavailable: page.unavailable,
            failed: false,
          })
        );
      } catch (error) {
        console.error('Failed to load Bluesky posts:', error);
        if (feedGenerationRef.current !== generation) return;
        setFeedCache((prev) =>
          withCachedFeed(prev, actor, filter, { items: [], cursor: undefined, unavailable: null, failed: true })
        );
      }
    };
    fetchFirstPage();
  }, [actor, filter]);

  const loaded = data !== null && !('error' in data) ? data : undefined;
  const currentFeed = cachedFeedOf(feedCache, actor, filter);

  const loadMore = useCallback(async (cursor: string) => {
    if (actor === undefined || filter === undefined || isFetchingMoreRef.current) return;
    isFetchingMoreRef.current = true;
    const generation = feedGenerationRef.current;
    try {
      const page = await fetchBlueskyAuthorFeed(actor, cursor, filter);
      if (feedGenerationRef.current !== generation) return;
      const next = page.items.length === 0 || page.cursor === cursor ? undefined : page.cursor ?? undefined;
      setFeedCache((prev) =>
        withUpdatedCachedFeed(prev, actor, filter, (prevFeed) => ({
          ...prevFeed,
          items: appendUniqueBy(prevFeed.items, page.items, (item) => item.feedItemId),
          cursor: next,
        }))
      );
    } catch (error) {
      console.error('Failed to load more posts:', error);
    } finally {
      if (feedGenerationRef.current === generation) isFetchingMoreRef.current = false;
    }
  }, [actor, filter]);

  useInfiniteScroll({
    nextCursor: currentFeed?.cursor,
    onLoadMore: loadMore,
  });

  const selectTab = useCallback((next: BlueskyProfileTab) => {
    setTab(next);
    replaceScreenUrl(`${window.location.pathname}${withProfileTab(window.location.search, next)}`);
  }, []);

  const toggleFollow = async (follow: boolean) => {
    if (loaded === undefined || isTogglingFollowRef.current) return;
    isTogglingFollowRef.current = true;
    setIsTogglingFollow(true);
    try {
      const followUri = loaded.followUri ?? undefined;
      let nextFollowUri: string | null = null;
      if (follow) {
        nextFollowUri = (await followBlueskyActor(loaded.profile.did, followUri)).followUri;
      } else {
        await unfollowBlueskyActor(loaded.profile.did, followUri);
      }
      setData((prev) => prev === null || 'error' in prev ? prev : { ...prev, followUri: nextFollowUri });
    } catch (error) {
      console.error(follow ? 'Failed to follow:' : 'Failed to unfollow:', error);
      showToast(blueskyFollowFailureMessage(error), 'error');
    } finally {
      isTogglingFollowRef.current = false;
      setIsTogglingFollow(false);
    }
  };

  const toggleMute = async (mute: boolean) => {
    if (loaded === undefined || isTogglingMuteRef.current) return;
    isTogglingMuteRef.current = true;
    setIsTogglingMute(true);
    try {
      const result = mute ? await muteBlueskyActor(loaded.profile.did) : await unmuteBlueskyActor(loaded.profile.did);
      publishPostChange({
        kind: mute ? 'blueskyActorHidden' : 'blueskyActorShown',
        did: loaded.profile.did,
        by: 'mute',
      });
      setData((prev) =>
        prev === null || 'error' in prev || prev.moderation === null
          ? prev
          : { ...prev, moderation: { ...prev.moderation, muted: result.muted } }
      );
    } catch (error) {
      console.error(mute ? 'Failed to mute:' : 'Failed to unmute:', error);
      showToast(blueskyModerationFailureMessage('mute', error), 'error');
    } finally {
      isTogglingMuteRef.current = false;
      setIsTogglingMute(false);
    }
  };

  const toggleBlock = async (block: boolean) => {
    if (loaded === undefined || isTogglingBlockRef.current) return;
    if (block) {
      const confirmed = await confirmDialog({
        title: `@${loaded.profile.handle} をブロックしますか？`,
        description: 'お互いの投稿が表示されなくなり、返信やメンションもできなくなります',
        confirmLabel: 'ブロック',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    isTogglingBlockRef.current = true;
    setIsTogglingBlock(true);
    try {
      const blockUri = loaded.moderation?.blockUri ?? undefined;
      const result = block
        ? await blockBlueskyActor(loaded.profile.did)
        : await unblockBlueskyActor(loaded.profile.did, blockUri);
      publishPostChange({
        kind: block ? 'blueskyActorHidden' : 'blueskyActorShown',
        did: loaded.profile.did,
        by: 'block',
      });
      setData((prev) =>
        prev === null || 'error' in prev || prev.moderation === null
          ? prev
          : {
            ...prev,
            moderation: { ...prev.moderation, blockUri: result.blockUri },
          }
      );
    } catch (error) {
      console.error(block ? 'Failed to block:' : 'Failed to unblock:', error);
      showToast(blueskyModerationFailureMessage('block', error), 'error');
    } finally {
      isTogglingBlockRef.current = false;
      setIsTogglingBlock(false);
    }
  };

  const closeReport = () => {
    setIsReportOpen(false);
    setReportError(undefined);
  };

  const submitReport = async (input: { category: ReportCategory; comment: string }) => {
    if (loaded === undefined || isReportingRef.current) return;
    isReportingRef.current = true;
    setIsReporting(true);
    setReportError(undefined);
    try {
      await reportBlueskyActor({ did: loaded.profile.did, ...input });
      closeReport();
      showToast('通報しました');
    } catch (error) {
      console.error('Failed to report:', error);
      setReportError(blueskyModerationFailureMessage('report', error));
    } finally {
      isReportingRef.current = false;
      setIsReporting(false);
    }
  };

  const openMessage = async () => {
    if (loaded === undefined || isOpeningMessageRef.current) return;
    isOpeningMessageRef.current = true;
    setIsOpeningMessage(true);
    setMessageError(null);
    try {
      const { convoId } = await openBlueskyChatConvo(loaded.profile.did);
      navigation.assign(chatConvoPath(convoId));
    } catch (error) {
      console.error('Failed to open the Bluesky conversation:', error);
      setMessageError(chatErrorMessageOf(error));
      isOpeningMessageRef.current = false;
      setIsOpeningMessage(false);
    }
  };

  if (data === null) {
    return <ProfilePlaceholder />;
  }

  if ('error' in data) {
    return <Notice tone='error'>{data.error}</Notice>;
  }

  return (
    <>
      <BlueskyProfilePage
        profile={data.profile}
        items={currentFeed?.items ?? []}
        feedNotice={currentFeed === undefined ? null : blueskyFeedNoticeMessage(currentFeed)}
        isFeedLoading={currentFeed === undefined}
        isFollowing={data.followUri !== null}
        isTogglingFollow={isTogglingFollow}
        moderation={data.moderation}
        isTogglingMute={isTogglingMute}
        isTogglingBlock={isTogglingBlock}
        isOpeningMessage={isOpeningMessage}
        messageError={messageError}
        onFollow={() => toggleFollow(true)}
        onUnfollow={() => toggleFollow(false)}
        onMute={() => toggleMute(true)}
        onUnmute={() => toggleMute(false)}
        onBlock={() => toggleBlock(true)}
        onUnblock={() => toggleBlock(false)}
        onReport={() => setIsReportOpen(true)}
        onMessage={openMessage}
        actions={actions}
        tab={tab}
        onSelectTab={selectTab}
      >
        {isBlueskyFollowListTab(tab)
          ? <BlueskyProfileFollowList key={`${tab}:${data.profile.did}`} actor={data.profile.did} kind={tab} />
          : (tab === 'feeds' || tab === 'lists')
            && <BlueskyProfileCollection key={tab} actor={data.profile.did} kind={tab} />}
      </BlueskyProfilePage>
      <BlueskyReplyModal dialog={replyDialog} />
      <BlueskyReportPostModal reportDialog={reportDialog} {...(notice === undefined ? {} : { notice })} />
      <ReportModal
        targetLabel={`@${data.profile.handle}`}
        isOpen={isReportOpen}
        isSubmitting={isReporting}
        {...(reportError === undefined ? {} : { error: reportError })}
        onSubmit={submitReport}
        onClose={closeReport}
      />
      <BlueskyQuoteModal dialog={quoteDialog} />
    </>
  );
};
