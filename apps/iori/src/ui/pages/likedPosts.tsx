import { useEffect, useState } from 'hono/jsx';

import { favouritesUrl, fetchFavourites } from '../api/mastodonClient.ts';
import { BlueskyLikedPosts } from '../components/BlueskyLikedPosts.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { NewItemsPill } from '../components/NewItemsPill.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { textButtonClass } from '../components/styles.ts';
import { TabList } from '../components/Tabs.tsx';
import { scrollToTop } from '../hooks/scrollTop.ts';
import { useBlueskyStatus } from '../hooks/useBlueskyStatus.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { useViewerStatuses } from '../hooks/useViewerStatuses.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { pushScreenUrl } from '../router/screenUrl.ts';
import {
  LIKED_POSTS_SOURCE_TABS,
  type LikedPostsSource,
  parseLikedPostsSource,
  withLikedPostsSource,
} from './likedPostsSource.ts';

const FediverseLikedPosts = () => {
  const { statuses, newStatuses, isLoading, error } = useViewerStatuses({
    name: 'likes:fediverse',
    url: favouritesUrl(),
    fetchPage: fetchFavourites,
    failureText: 'いいねした投稿を読み込めませんでした',
  });
  const actions = useStatusListActions();
  const reply = useReplyDialog();

  if (isLoading) {
    return <Loading />;
  }

  if (error) {
    return <Notice tone='error' class='py-4'>{error}</Notice>;
  }

  if (statuses === undefined) return null;

  return (
    <>
      <NewItemsPill
        count={newStatuses.length}
        unit='投稿'
        authors={newStatuses.map((status) => status.account)}
        onShow={scrollToTop}
      />
      <FediverseReplyModal dialog={reply} />
      <div>
        {statuses.length > 0
          ? (
            statuses.map((status) => (
              <PostView
                key={status.id}
                status={status}
                isLoggedIn
                {...statusActionProps(actions)}
                onReply={reply.openReplyDialog}
              />
            ))
          )
          : <EmptyText>いいねした投稿はまだありません</EmptyText>}
      </div>
    </>
  );
};

export const LikedPostsScreen = () => {
  useListShortcuts('posts');
  const [source, setSource] = useState<LikedPostsSource>(() => parseLikedPostsSource(window.location.search));
  const { status, loadFailed } = useBlueskyStatus('likes:blueskyStatus');
  const blueskyEnabled = status?.enabled === true;
  const isBlueskyPending = source === 'bluesky' && status === undefined && !loadFailed;
  const shown: LikedPostsSource = source === 'bluesky' && blueskyEnabled ? 'bluesky' : 'fediverse';

  useEffect(() => {
    const handlePopState = () => setSource(parseLikedPostsSource(window.location.search));
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectSource = (next: LikedPostsSource) => {
    if (next === shown) return;
    pushScreenUrl(`${window.location.pathname}${withLikedPostsSource(window.location.search, next)}`);
    setSource(next);
  };

  return (
    <section class='mb-8'>
      <PageHeader title='いいねした投稿'>
        <div class='flex flex-shrink-0 gap-4 md:hidden'>
          <a href='/bookmarks' class={textButtonClass}>ブックマーク</a>
          <a href='/feeds' class={textButtonClass}>フィード</a>
        </div>
      </PageHeader>

      {blueskyEnabled && (
        <TabList
          idPrefix='likes'
          label='いいねした投稿の取得元'
          tabs={LIKED_POSTS_SOURCE_TABS.map((tab) => ({ id: tab.source, label: tab.label }))}
          selected={shown}
          onSelect={handleSelectSource}
        />
      )}

      {isBlueskyPending ? null : shown === 'bluesky' ? <BlueskyLikedPosts /> : <FediverseLikedPosts />}
    </section>
  );
};
