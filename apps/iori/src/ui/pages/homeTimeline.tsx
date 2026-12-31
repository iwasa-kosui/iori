import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'hono/jsx';

import { displayStatus } from '../api/status.ts';
import { BlueskyStatusNotice } from '../components/BlueskyStatusNotice.tsx';
import { BlueskyTimelineItemView } from '../components/BlueskyTimelineItemView.tsx';
import { PostView } from '../components/PostView.tsx';
import { refreshRelativeTimes } from '../components/RelativeTime.tsx';
import { Spinner } from '../components/Spinner.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { OutsideTimelineContext, useTimelineContext } from '../contexts/TimelineContext.tsx';
import { type HomeItem, homeItemKey, homeItemPost } from '../hooks/homeFeed.ts';
import { spacerHeight, TimelineWindow } from '../hooks/timelineWindow.ts';
import { ITEM_KEY_ATTRIBUTE, type UseReadingPositionReturn } from '../hooks/useReadingPosition.ts';

type StatusRowProps = Parameters<typeof PostView>[0];

type RowState = Readonly<{
  currentAccountId: string;
  isDeleting: boolean;
  isEmojiReacting: boolean;
  myReactions: readonly string[] | undefined;
  isEmojiPickerOpen: boolean;
}>;

type RowHandlers = Readonly<{
  status: Omit<StatusRowProps, 'status' | keyof RowState>;
  bluesky: Omit<Parameters<typeof BlueskyTimelineItemView>[0], 'item'>;
}>;

type RowProps = RowState & Readonly<{ item: HomeItem; handlers: RowHandlers }>;

/** 一覧を混ぜ直すたびに HomeItem は作り直されるので、中の投稿で比べる */
const isSameRow = (before: RowProps, after: RowProps): boolean =>
  homeItemPost(before.item) === homeItemPost(after.item)
  && before.handlers === after.handlers
  && before.currentAccountId === after.currentAccountId
  && before.isDeleting === after.isDeleting
  && before.isEmojiReacting === after.isEmojiReacting
  && before.myReactions === after.myReactions
  && before.isEmojiPickerOpen === after.isEmojiPickerOpen;

const TimelineRow = memo(({ item, handlers, ...status }: RowProps) =>
  item.kind === 'bluesky'
    ? <BlueskyTimelineItemView item={item.item} {...handlers.bluesky} />
    : <PostView status={item.status} isLoggedIn {...handlers.status} {...status} />, isSameRow);

const useRowHandlers = (): RowHandlers => {
  const {
    actions,
    reportPost,
    blueskyLike,
    blueskyRepost,
    blueskyBookmark,
    blueskyReply,
    blueskyQuote,
    blueskyModeration,
    blueskyDelete,
    reply,
    quote,
    edit,
    thread,
    ui,
  } = useTimelineContext();
  const status: RowHandlers['status'] = {
    ...statusActionProps(actions),
    onDelete: actions.deletePost,
    onMute: actions.muteAccount,
    onBlock: actions.blockAccount,
    onReport: reportPost.open,
    onEmojiReact: actions.emojiReact,
    onUndoEmojiReact: actions.undoEmojiReact,
    onToggleEmojiPicker: ui.toggleEmojiPicker,
    onReply: reply.openReplyDialog,
    onQuote: quote.open,
    onEdit: edit.open,
    onShowThread: thread.showThread,
  };
  const bluesky: RowHandlers['bluesky'] = {
    onReply: blueskyReply.open,
    onQuote: blueskyQuote.open,
    onLike: blueskyLike.like,
    onUndoLike: blueskyLike.undoLike,
    onRepost: blueskyRepost.repost,
    onUndoRepost: blueskyRepost.undoRepost,
    onBookmark: blueskyBookmark.bookmark,
    onUndoBookmark: blueskyBookmark.unbookmark,
    onMuteThread: blueskyModeration.onMuteThread,
    onUnmuteThread: blueskyModeration.onUnmuteThread,
    onMuteAuthor: blueskyModeration.onMuteAuthor,
    onBlockAuthor: blueskyModeration.onBlockAuthor,
    onReportPost: blueskyModeration.onReportPost,
    onDeletePost: blueskyDelete.onDeletePost,
  };
  return useMemo(() => ({ status, bluesky }), [...Object.values(status), ...Object.values(bluesky)]);
};

const SPACER_ATTRIBUTE = 'data-timeline-spacer';

const isSpacerShown = (): boolean =>
  [...document.querySelectorAll(`[${SPACER_ATTRIBUTE}]`)].some((spacer) => {
    const { top, bottom } = spacer.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight;
  });

const useTimelineWindow = (keys: readonly string[], reading: UseReadingPositionReturn) => {
  const [shown, setShown] = useState(() => TimelineWindow.around(keys, reading.saved.anchor?.key, window.innerHeight));
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const { keepPosition } = reading;

  useLayoutEffect(() => keepPosition(), [shown, keepPosition]);

  useEffect(() => {
    if (shown.kind === 'all') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        // 空白が見えているときは、少しずつ足すのを待たせない
        const next = isSpacerShown() ? TimelineWindow.all : TimelineWindow.widen(shown, keysRef.current ?? keys);
        setShown(next);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [shown]);

  return TimelineWindow.rangeOf(shown, keys);
};

const Spacer = ({ keys, heights }: Readonly<{ keys: readonly string[]; heights: ReadonlyMap<string, number> }>) =>
  keys.length === 0
    ? null
    : <div {...{ [SPACER_ATTRIBUTE]: '' }} style={{ height: `${spacerHeight(keys, heights)}px` }} />;

export const HomeTimeline = () => {
  const { data, items, actions, blueskyStatus, ui, reading, timeline } = useTimelineContext();
  const handlers = useRowHandlers();
  const keys = items.map(homeItemKey);
  const range = useTimelineWindow(keys, reading);

  // 行は中身が変わるまで描き直さないので、時刻だけを別に合わせる
  useEffect(refreshRelativeTimes, [items]);

  if (!data) return null;

  const { actionState } = actions;
  const enteringKeys = keys.filter((key) => reading.enteringKeys.has(key));
  const enterStyleOf = (key: string) => {
    const order = enteringKeys.indexOf(key);
    return order < 0 ? {} : { animation: `iori-timeline-enter 180ms ease ${Math.min(order, 8) * 40}ms both` };
  };
  const hasMore = data.nextMaxId !== undefined || data.bluesky.cursor !== undefined;

  return (
    <section>
      <style>
        {`@keyframes iori-timeline-enter {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          [${ITEM_KEY_ATTRIBUTE}] { animation: none !important; }
        }`}
      </style>
      <BlueskyStatusNotice
        status={blueskyStatus.status}
        page='home'
        clientLoadFailed={timeline.blueskyLoadFailed}
      />
      <OutsideTimelineContext>
        <Spacer key='above' keys={keys.slice(0, range.from)} heights={reading.saved.heights} />
        {items.slice(range.from, range.to).map((item) => {
          const key = homeItemKey(item);
          const postId = item.kind === 'status' ? displayStatus(item.status).id : undefined;
          return (
            <div key={key} {...{ [ITEM_KEY_ATTRIBUTE]: key }} style={enterStyleOf(key)}>
              <TimelineRow
                item={item}
                handlers={handlers}
                currentAccountId={data.me.id}
                isDeleting={postId !== undefined && actionState.deletingPostId === postId}
                isEmojiReacting={postId !== undefined && actionState.emojiReactingPostId === postId}
                myReactions={postId === undefined ? undefined : actionState.myReactions.get(postId)}
                isEmojiPickerOpen={item.kind === 'status' && ui.emojiPickerOpenFor === item.status.id}
              />
            </div>
          );
        })}
        <Spacer key='below' keys={keys.slice(range.to)} heights={reading.saved.heights} />
      </OutsideTimelineContext>
      {hasMore && (
        <div
          class='flex justify-center py-6 text-muted'
          aria-hidden={!timeline.isLoadingMore}
        >
          <span style={{ opacity: timeline.isLoadingMore ? 1 : 0, transition: 'opacity 150ms ease' }}>
            <Spinner />
          </span>
        </div>
      )}
    </section>
  );
};
