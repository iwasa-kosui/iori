import { blueskyBookmarksLoadErrorMessage } from '../api/blueskyBookmarkClient.ts';
import { useBlueskyBookmarksList } from '../hooks/useBlueskyBookmarksList.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { blueskyItemActionProps } from './blueskyPostActions.ts';
import { BlueskyReplyModal } from './BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from './BlueskyReportPostModal.tsx';
import { BlueskyTimelineItemView } from './BlueskyTimelineItemView.tsx';
import { secondaryButtonClass } from './styles.ts';

const mutedTextClass = 'py-8 text-center text-sm text-muted';

const EMPTY_MESSAGE = 'Bluesky でブックマークした投稿はまだありません';

export const BlueskyBookmarksList = () => {
  const { state, reload, retryLoadMore, updateItems } = useBlueskyBookmarksList();
  const { actions, replyDialog, reportDialog, notice } = useBlueskyUriActions(updateItems);

  if (state.kind === 'loading') return <p class={mutedTextClass}>読み込んでいます</p>;
  if (state.kind === 'error') {
    return (
      <div class='space-y-3 text-center'>
        <p class={mutedTextClass}>{blueskyBookmarksLoadErrorMessage(state.error)}</p>
        <button type='button' class={secondaryButtonClass} onClick={reload}>もう一度読み込む</button>
      </div>
    );
  }
  return (
    <>
      {state.items.length === 0
        ? <p class={mutedTextClass}>{EMPTY_MESSAGE}</p>
        : (
          <div>
            {state.items.map((item) => (
              <BlueskyTimelineItemView key={item.feedItemId} item={item} {...blueskyItemActionProps(actions, item)} />
            ))}
          </div>
        )}
      {state.loadMoreFailure !== undefined && (
        <div class='space-y-3 py-4 text-center'>
          <p class='text-sm text-muted'>
            {blueskyBookmarksLoadErrorMessage(state.loadMoreFailure.error)}
          </p>
          <button type='button' class={secondaryButtonClass} disabled={state.isLoadingMore} onClick={retryLoadMore}>
            もう一度読み込む
          </button>
        </div>
      )}
      <BlueskyReplyModal dialog={replyDialog} />
      <BlueskyReportPostModal reportDialog={reportDialog} {...(notice === undefined ? {} : { notice })} />
    </>
  );
};
