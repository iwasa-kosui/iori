import { useCallback, useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { favouritesUrl, fetchFavourites, isUnauthorizedError } from '../api/mastodonClient.ts';
import { readPageCache, writePageCache } from '../api/pageCache.ts';
import { clearAllCache } from '../api/responseCache.ts';
import { updateStatusesByPostId } from '../api/status.ts';
import { BlueskyLikedPosts } from '../components/BlueskyLikedPosts.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { segmentListClass, segmentTabClass, textButtonClass } from '../components/styles.ts';
import { appendUniqueById } from '../hooks/appendUnique.ts';
import { canStartPageLoadMore } from '../hooks/loadMoreGuard.ts';
import { useBlueskyStatus } from '../hooks/useBlueskyStatus.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import {
  LIKED_POSTS_SOURCE_TABS,
  type LikedPostsSource,
  parseLikedPostsSource,
  withLikedPostsSource,
} from './likedPostsSource.ts';

type LikedPostsData = Readonly<{
  statuses: readonly Status[];
  nextMaxId: string | undefined;
}>;

const readCachedLikedPosts = (): LikedPostsData | null => {
  const cached = readPageCache<Status>(favouritesUrl());
  return cached === undefined ? null : { statuses: cached.items, nextMaxId: cached.nextMaxId };
};

const FediverseLikedPosts = () => {
  const [cached] = useState(readCachedLikedPosts);
  const [data, setData] = useState<LikedPostsData | null>(cached);
  const [isLoading, setIsLoading] = useState(cached === null);
  const [error, setError] = useState('');
  const [isFirstPageSettled, setIsFirstPageSettled] = useState(false);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const fetchLikedPosts = async () => {
      try {
        const page = await fetchFavourites();
        writePageCache(favouritesUrl(), page);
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
            : 'いいねした投稿を読み込めませんでした',
        );
      } finally {
        setIsLoading(false);
        setIsFirstPageSettled(true);
      }
    };
    fetchLikedPosts();
  }, []);

  const loadMore = useCallback(async (maxId: string) => {
    if (!canStartPageLoadMore(isLoadingMoreRef.current === true, isFirstPageSettled)) return;
    isLoadingMoreRef.current = true;
    try {
      const page = await fetchFavourites({ maxId });
      const nextMaxId = page.items.length === 0 || page.nextMaxId === maxId ? undefined : page.nextMaxId;
      setData((prev) => prev === null ? prev : { statuses: appendUniqueById(prev.statuses, page.items), nextMaxId });
    } catch (loadError) {
      console.error('Failed to load more liked posts:', loadError);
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
    return <Loading />;
  }

  if (error) {
    return <Notice tone='error' class='py-4'>{error}</Notice>;
  }

  if (!data) return null;

  return (
    <>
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
          : <EmptyText>いいねした投稿はまだありません</EmptyText>}
      </div>
    </>
  );
};

const LikedPostsPage = () => {
  const [source, setSource] = useState<LikedPostsSource>(() => parseLikedPostsSource(window.location.search));
  const { status, loadFailed } = useBlueskyStatus();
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
    window.history.pushState(
      null,
      '',
      `${window.location.pathname}${withLikedPostsSource(window.location.search, next)}`,
    );
    setSource(next);
  };

  return (
    <section class='mb-8'>
      <div class='flex items-center justify-between gap-3'>
        <h1 class='py-2 text-xl font-bold text-ink'>いいねした投稿</h1>
        <div class='flex gap-4 md:hidden'>
          <a href='/bookmarks' class={textButtonClass}>ブックマーク</a>
          <a href='/feeds' class={textButtonClass}>フィード</a>
        </div>
      </div>

      {blueskyEnabled && (
        <div role='tablist' class={`${segmentListClass} mb-3 self-start`}>
          {LIKED_POSTS_SOURCE_TABS.map((tab) => (
            <button
              key={tab.source}
              type='button'
              role='tab'
              aria-selected={tab.source === shown}
              class={segmentTabClass(tab.source === shown)}
              onClick={() => handleSelectSource(tab.source)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {isBlueskyPending ? null : shown === 'bluesky' ? <BlueskyLikedPosts /> : <FediverseLikedPosts />}
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<LikedPostsPage />, root);
}
