import { useCallback, useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { bookmarksUrl, fetchBookmarks, isUnauthorizedError } from '../api/mastodonClient.ts';
import { readPageCache, writePageCache } from '../api/pageCache.ts';
import { clearAllCache } from '../api/responseCache.ts';
import { updateStatusesByPostId } from '../api/status.ts';
import { BlueskyBookmarksList } from '../components/BlueskyBookmarksList.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { pageTitleClass, segmentListClass, segmentTabClass } from '../components/styles.ts';
import { appendUniqueById } from '../hooks/appendUnique.ts';
import { canStartPageLoadMore } from '../hooks/loadMoreGuard.ts';
import { useBlueskyStatus } from '../hooks/useBlueskyStatus.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import {
  BOOKMARKS_SOURCE_TABS,
  type BookmarksSource,
  parseBookmarksSource,
  resolveBookmarksSource,
  withBookmarksSource,
} from './bookmarksSource.ts';

type BookmarksData = Readonly<{
  statuses: readonly Status[];
  nextMaxId: string | undefined;
}>;

const readCachedBookmarks = (): BookmarksData | null => {
  const cached = readPageCache<Status>(bookmarksUrl());
  return cached === undefined ? null : { statuses: cached.items, nextMaxId: cached.nextMaxId };
};

const FediverseBookmarks = () => {
  const [cached] = useState(readCachedBookmarks);
  const [data, setData] = useState<BookmarksData | null>(cached);
  const [isLoading, setIsLoading] = useState(cached === null);
  const [error, setError] = useState('');
  const [isFirstPageSettled, setIsFirstPageSettled] = useState(false);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const loadBookmarks = async () => {
      try {
        const page = await fetchBookmarks();
        writePageCache(bookmarksUrl(), page);
        setData({ statuses: page.items, nextMaxId: page.nextMaxId });
      } catch (fetchError) {
        if (isUnauthorizedError(fetchError)) {
          clearAllCache();
          window.location.href = '/sign-in';
          return;
        }
        if (cached !== null) return;
        setError(
          fetchError instanceof TypeError
            ? '通信に失敗しました。もう一度お試しください'
            : 'ブックマークを読み込めませんでした',
        );
      } finally {
        setIsLoading(false);
        setIsFirstPageSettled(true);
      }
    };
    loadBookmarks();
  }, []);

  const loadMore = useCallback(async (maxId: string) => {
    if (!canStartPageLoadMore(isLoadingMoreRef.current === true, isFirstPageSettled)) return;
    isLoadingMoreRef.current = true;
    try {
      const page = await fetchBookmarks({ maxId });
      const nextMaxId = page.items.length === 0 || page.nextMaxId === maxId ? undefined : page.nextMaxId;
      setData((prev) => prev === null ? prev : { statuses: appendUniqueById(prev.statuses, page.items), nextMaxId });
    } catch (loadError) {
      console.error('Failed to load more bookmarks:', loadError);
    } finally {
      isLoadingMoreRef.current = false;
    }
  }, [isFirstPageSettled]);

  useInfiniteScroll({ nextCursor: data?.nextMaxId, onLoadMore: loadMore, isFirstPageSettled });

  const updateStatus = useCallback((postId: string, updater: (status: Status) => Status) => {
    setData((prev) =>
      prev === null ? prev : { ...prev, statuses: updateStatusesByPostId(prev.statuses, postId, updater) }
    );
  }, []);

  const actions = useStatusListActions(updateStatus);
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

  if (!data) return null;

  return (
    <section class='mb-8'>
      <FediverseReplyModal dialog={reply} />
      <div>
        {data.statuses.length > 0
          ? (
            data.statuses.map((status) => (
              <PostView
                key={status.id}
                status={status}
                isLoggedIn
                {...statusActionProps(actions, status)}
                onReply={reply.openReplyDialog}
              />
            ))
          )
          : <EmptyText>ブックマークした投稿はまだありません</EmptyText>}
      </div>
    </section>
  );
};

const BookmarksPage = () => {
  const blueskyStatus = useBlueskyStatus();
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
    window.history.pushState(
      null,
      '',
      `${window.location.pathname}${withBookmarksSource(window.location.search, next)}`,
    );
    setSource(next);
  };

  return (
    <section class='mb-8'>
      <h1 class={pageTitleClass}>ブックマーク</h1>
      {blueskyEnabled === true && (
        <div role='tablist' class={`${segmentListClass} mb-3 self-start`}>
          {BOOKMARKS_SOURCE_TABS.map((tab) => (
            <button
              key={tab.source}
              type='button'
              role='tab'
              aria-selected={tab.source === visible}
              class={segmentTabClass(tab.source === visible)}
              onClick={() => handleSelectSource(tab.source)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {visible === 'fediverse' && <FediverseBookmarks />}
      {visible === 'bluesky' && <BlueskyBookmarksList />}
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<BookmarksPage />, root);
}
