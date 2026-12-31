import { blueskyBookmarksLoadErrorMessage } from '../api/blueskyBookmarkClient.ts';
import { RefreshedList } from '../hooks/refreshedList.ts';
import { blueskyItemKey } from '../hooks/savedLists.ts';
import { scrollToTop } from '../hooks/scrollTop.ts';
import { useBlueskyBookmarksList } from '../hooks/useBlueskyBookmarksList.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { blueskyItemActionProps } from './blueskyPostActions.ts';
import { BlueskyReplyModal } from './BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from './BlueskyReportPostModal.tsx';
import { BlueskyTimelineItemView } from './BlueskyTimelineItemView.tsx';
import { NewItemsPill } from './NewItemsPill.tsx';
import { EmptyText, LoadFailure, Loading } from './Notice.tsx';
import { secondaryButtonClass } from './styles.ts';

const EMPTY_MESSAGE = 'Bluesky でブックマークした投稿はまだありません';

export const BlueskyBookmarksList = () => {
  const { state, reload, retryLoadMore } = useBlueskyBookmarksList();
  const { actions, replyDialog, reportDialog, notice } = useBlueskyUriActions();

  if (state.kind === 'loading') return <Loading />;
  if (state.kind === 'error') {
    return <LoadFailure message={blueskyBookmarksLoadErrorMessage(state.error)} onRetry={reload} />;
  }
  const newItems = RefreshedList.newItems(state, blueskyItemKey);
  return (
    <>
      <NewItemsPill
        count={newItems.length}
        unit='投稿'
        authors={newItems.map((item) => ({ id: item.feedItemId, avatar: item.authorAvatar }))}
        onShow={scrollToTop}
      />
      {state.items.length === 0
        ? <EmptyText>{EMPTY_MESSAGE}</EmptyText>
        : (
          <div>
            {state.items.map((item) => (
              <BlueskyTimelineItemView key={item.feedItemId} item={item} {...blueskyItemActionProps(actions)} />
            ))}
          </div>
        )}
      {state.loadMoreFailure !== undefined && (
        <div class='space-y-3 py-4 text-center'>
          <p class='text-sm text-danger'>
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
