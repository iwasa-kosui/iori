import { useEffect, useState } from 'hono/jsx';

import { bookmarksUrl, fetchBookmarks } from '../api/mastodonClient.ts';
import { BlueskyBookmarksList } from '../components/BlueskyBookmarksList.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { NewItemsPill } from '../components/NewItemsPill.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { TabList } from '../components/Tabs.tsx';
import { scrollToTop } from '../hooks/scrollTop.ts';
import { useBlueskyStatus } from '../hooks/useBlueskyStatus.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { useViewerStatuses } from '../hooks/useViewerStatuses.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { pushScreenUrl } from '../router/screenUrl.ts';
import {
  BOOKMARKS_SOURCE_TABS,
  type BookmarksSource,
  parseBookmarksSource,
  resolveBookmarksSource,
  withBookmarksSource,
} from './bookmarksSource.ts';

const FediverseBookmarks = () => {
  const { statuses, newStatuses, isLoading, error } = useViewerStatuses({
    name: 'bookmarks:fediverse',
    url: bookmarksUrl(),
    fetchPage: fetchBookmarks,
    failureText: 'ブックマークを読み込めませんでした',
  });
  const actions = useStatusListActions();
  const reply = useReplyDialog();

  if (isLoading) {
    return (
      <section class='mb-8'>
        <Loading />
      </section>
    );
  }

  if (error) {
    return (
      <section class='mb-8'>
        <Notice tone='error' class='py-4'>{error}</Notice>
      </section>
    );
  }

  if (statuses === undefined) return null;

  return (
    <section class='mb-8'>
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
          : <EmptyText>ブックマークした投稿はまだありません</EmptyText>}
      </div>
    </section>
  );
};

export const BookmarksScreen = () => {
  useListShortcuts('posts');
  const blueskyStatus = useBlueskyStatus('bookmarks:blueskyStatus');
  const [source, setSource] = useState<BookmarksSource>(() => parseBookmarksSource(window.location.search));
  const blueskyEnabled = blueskyStatus.status === undefined
    ? blueskyStatus.loadFailed ? false : undefined
    : blueskyStatus.status.enabled;
  const visible = resolveBookmarksSource(source, blueskyEnabled);

  useEffect(() => {
    const handlePopState = () => setSource(parseBookmarksSource(window.location.search));
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectSource = (next: BookmarksSource) => {
    if (next === source) return;
    pushScreenUrl(`${window.location.pathname}${withBookmarksSource(window.location.search, next)}`);
    setSource(next);
  };

  return (
    <section class='mb-8'>
      <PageHeader title='ブックマーク' />
      {blueskyEnabled === true && (
        <TabList
          idPrefix='bookmarks'
          label='ブックマークの取得元'
          tabs={BOOKMARKS_SOURCE_TABS.map((tab) => ({ id: tab.source, label: tab.label }))}
          selected={source}
          onSelect={handleSelectSource}
        />
      )}
      {visible === 'fediverse' && <FediverseBookmarks />}
      {visible === 'bluesky' && <BlueskyBookmarksList />}
    </section>
  );
};
