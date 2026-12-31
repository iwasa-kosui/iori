import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { Notification } from '../../adaptor/mastodon/entities.ts';
import {
  fetchNotifications,
  fetchVerifyCredentials,
  isUnauthorizedError,
  markBlueskyNotificationsSeen,
  NOTIFICATION_TYPES,
  notificationsUrl,
  saveNotificationsMarker,
} from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { fetchUnreadNotificationCount, NOTIFICATIONS_READ_EVENT } from '../api/notificationBadge.ts';
import { readMeCache, readPageCache, writeMeCache, writePageCache } from '../api/pageCache.ts';
import { BlueskyStatusNotice } from '../components/BlueskyStatusNotice.tsx';
import { NewItemsPill } from '../components/NewItemsPill.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { NotificationItem, ReactionsNotificationItem } from '../components/NotificationItem.tsx';
import { cardClass, pageTitleClass, secondaryButtonClass, textButtonClass } from '../components/styles.ts';
import { canStartPageLoadMore } from '../hooks/loadMoreGuard.ts';
import { scrollToTop, useIsAtTop, useShowAtTop } from '../hooks/scrollTop.ts';
import { useBlueskyStatus } from '../hooks/useBlueskyStatus.ts';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.ts';
import { ITEM_ATTRIBUTE } from '../keyboard/attributes.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { knownContent } from '../router/knownContent.ts';
import { savedKind } from '../router/screenStore.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { NotificationFeed } from './notificationFeed.ts';
import { toggleGroup } from './notificationGroups.ts';
import { latestBlueskyNotificationAt } from './notificationSeen.ts';

const readCachedNotifications = (): NotificationFeed | null => {
  const page = readPageCache<Notification>(notificationsUrl(NOTIFICATION_TYPES));
  const me = readMeCache();
  return page === undefined || me === undefined ? null : NotificationFeed.of(me.username, page, 0);
};

const savedFeedKind = savedKind<NotificationFeed | null>({
  countOf: (feed) => feed?.notifications.length ?? 0,
  toSaved: (feed, moment) => feed === null ? undefined : moment === 'leaving' ? NotificationFeed.seen(feed) : feed,
  withPostChange: (feed, change) => feed === null ? null : NotificationFeed.changePosts(feed, change),
});

export const NotificationsScreen = () => {
  const [data, setData] = useScreenState('notifications:feed', readCachedNotifications, savedFeedKind);
  const [hadFeed] = useState(data !== null);
  const [isLoading, setIsLoading] = useState(!hadFeed);
  const [error, setError] = useState('');
  const [isFirstPageSettled, setIsFirstPageSettled] = useState(false);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [isRefreshed, setIsRefreshed] = useState(false);
  const isMarkedRef = useRef(false);
  const loadingCursorRef = useRef<string | undefined>(undefined);
  const isAtTop = useIsAtTop();
  const blueskyStatus = useBlueskyStatus('notifications:blueskyStatus');
  useListShortcuts('notifications');

  useEffect(() => {
    const fetchFirstPage = async () => {
      try {
        // 既読の位置を進める前に、未読の件数を読む
        const [page, me, unreadCount] = await Promise.all([
          fetchNotifications(NOTIFICATION_TYPES),
          fetchVerifyCredentials(),
          fetchUnreadNotificationCount(window.fetch.bind(window)),
        ]);
        writePageCache(notificationsUrl(NOTIFICATION_TYPES), page);
        writeMeCache(me);
        setData((prev) =>
          prev === null
            ? NotificationFeed.of(me.username, page, unreadCount ?? 0)
            : NotificationFeed.refresh(prev, page, unreadCount ?? 0, isAtTop())
        );
        setIsRefreshed(true);
      } catch (fetchError) {
        if (isUnauthorizedError(fetchError)) {
          leaveForSignIn();
          return;
        }
        if (hadFeed) return;
        setError(
          fetchError instanceof TypeError ? '通信に失敗しました。もう一度お試しください' : '通知を読み込めませんでした',
        );
      } finally {
        setIsLoading(false);
        setIsFirstPageSettled(true);
      }
    };
    if (readIsLoggedIn(document)) fetchFirstPage();
    else leaveForSignIn();
  }, []);

  const newest = data === null || !isRefreshed ? undefined : NotificationFeed.newestSeen(data);

  useEffect(() => {
    // 見せた後に先頭の通知が消えても、既読の位置を戻さない
    if (data === null || newest === undefined || isMarkedRef.current === true) return;
    isMarkedRef.current = true;
    saveNotificationsMarker(newest.id).then(() => {
      window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT));
    }, (markerError) => {
      console.error('Failed to save the notifications marker:', markerError);
    });
    const seenAt = latestBlueskyNotificationAt(data.notifications);
    if (seenAt !== undefined) {
      markBlueskyNotificationsSeen(seenAt).catch((seenError) => {
        console.error('Failed to mark the Bluesky notifications as seen:', seenError);
      });
    }
  }, [newest]);

  const loadMore = useCallback(async (maxId: string) => {
    if (!canStartPageLoadMore(loadingCursorRef.current === maxId, isFirstPageSettled)) return;
    loadingCursorRef.current = maxId;
    try {
      const page = await fetchNotifications(NOTIFICATION_TYPES, { maxId });
      setData((prev) => prev === null ? prev : NotificationFeed.append(prev, page, maxId));
    } catch (loadError) {
      console.error('Failed to load more notifications:', loadError);
    } finally {
      if (loadingCursorRef.current === maxId) loadingCursorRef.current = undefined;
    }
  }, [isFirstPageSettled]);

  useShowAtTop(
    data !== null && data.held !== undefined,
    useCallback(() => setData((prev) => prev === null ? prev : NotificationFeed.showHeld(prev)), []),
  );

  const canAutoLoad = data === null || NotificationFeed.canAutoLoad(data);
  useInfiniteScroll({ nextCursor: data?.nextMaxId, onLoadMore: loadMore, isFirstPageSettled, canAutoLoad });

  if (isLoading) {
    return (
      <section>
        <h1 class={pageTitleClass}>通知</h1>
        <Loading />
      </section>
    );
  }

  if (error) {
    return (
      <section>
        <h1 class={pageTitleClass}>通知</h1>
        <Notice tone='error'>{error}</Notice>
      </section>
    );
  }

  if (!data) return null;

  const newNotifications = NotificationFeed.newNotifications(data);

  return (
    <section>
      <NewItemsPill
        count={newNotifications.length}
        unit='通知'
        authors={newNotifications.map(({ account }) => account)}
        onShow={scrollToTop}
      />
      <div class='mb-4 flex min-h-10 items-center justify-between gap-3'>
        <h1 class='text-xl font-bold text-ink'>通知</h1>
        <a href='/settings/posting' class={textButtonClass}>通知の設定</a>
      </div>

      <div class='mb-3 empty:hidden'>
        <BlueskyStatusNotice
          status={blueskyStatus.status}
          page='notifications'
          clientLoadFailed={false}
        />
      </div>

      {data.notifications.length > 0
        ? (
          <div class={`${cardClass} space-y-0.5 p-1.5`}>
            {NotificationFeed.entries(data).map((entry) => (
              <div
                key={entry.key}
                class='rounded-xl'
                {...{ [ITEM_ATTRIBUTE]: entry.key }}
                onClickCapture={() =>
                  knownContent.rememberNotifications(
                    entry.type === 'single' ? [entry.notification] : entry.notifications,
                  )}
              >
                {entry.type === 'single'
                  ? (
                    <NotificationItem
                      notification={entry.notification}
                      recipientUsername={data.username}
                      isUnread={entry.isUnread}
                    />
                  )
                  : (
                    <ReactionsNotificationItem
                      entry={entry}
                      recipientUsername={data.username}
                      isOpen={openGroups.has(entry.groupId)}
                      onToggle={() => setOpenGroups((current) => toggleGroup(current, entry.groupId))}
                    />
                  )}
              </div>
            ))}
          </div>
        )
        : <EmptyText>通知はまだありません</EmptyText>}

      {!canAutoLoad && data.nextMaxId !== undefined && (
        <div class='mt-3 flex justify-center'>
          <button type='button' class={secondaryButtonClass} onClick={() => loadMore(data.nextMaxId!)}>
            さらに読み込む
          </button>
        </div>
      )}
    </section>
  );
};
