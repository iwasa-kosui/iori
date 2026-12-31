import { useCallback, useRef } from 'hono/jsx';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyFailureMessage, deleteBlueskyPost } from '../api/mastodonClient.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import { showToast } from '../components/toast.ts';
import { publishPostChange } from '../router/postChanges.ts';
import type { BlueskyItemsUpdater } from './optimisticBlueskyLike.ts';
import { runExclusive } from './optimisticFavourite.ts';
import { useBlueskyItemsChange } from './useBlueskyItemsChange.ts';

export const BLUESKY_DELETE_POST_CONFIRMATION = 'iori からクロスポストした投稿は、iori と Fediverse からも削除します';

export type UseBlueskyDeletePostOptions = Readonly<{
  onPostDeleted?: (item: IoriBlueskyTimelineItemBody) => void;
  onCrosspostDeleted?: (postId: string) => void;
}>;

export type UseBlueskyDeletePostReturn = Readonly<{
  onDeletePost: (item: IoriBlueskyTimelineItemBody) => Promise<void>;
}>;

export const withoutBlueskyPost = (
  items: readonly IoriBlueskyTimelineItemBody[],
  uri: string,
): readonly IoriBlueskyTimelineItemBody[] => {
  const kept = items.filter((item) => item.uri !== uri);
  return kept.length === items.length ? items : kept;
};

export const useBlueskyDeletePost = (
  shownItems: BlueskyItemsUpdater | undefined,
  options: UseBlueskyDeletePostOptions = {},
): UseBlueskyDeletePostReturn => {
  const { onPostDeleted, onCrosspostDeleted } = options;
  const updateItems = useBlueskyItemsChange(shownItems);
  const inFlightRef = useRef<Set<string>>(null);
  const inFlight = () => (inFlightRef.current ??= new Set<string>());

  const onDeletePost = useCallback(
    (item: IoriBlueskyTimelineItemBody) =>
      runExclusive(inFlight(), item.uri, async () => {
        const confirmed = await confirmDialog({
          title: '投稿を削除しますか？',
          description: BLUESKY_DELETE_POST_CONFIRMATION,
          confirmLabel: '削除',
          tone: 'danger',
        });
        if (!confirmed) return;
        let deleted;
        try {
          deleted = await deleteBlueskyPost(item.uri);
        } catch (error) {
          console.error('Failed to delete post:', error);
          showToast(blueskyFailureMessage('投稿の削除', error), 'error');
          return;
        }
        updateItems((items) => withoutBlueskyPost(items, item.uri));
        if (deleted.viaCrosspost) {
          publishPostChange({ kind: 'statusRemoved', postId: deleted.postId });
          onCrosspostDeleted?.(deleted.postId);
        }
        onPostDeleted?.(item);
      }),
    [updateItems, onPostDeleted, onCrosspostDeleted],
  );

  return { onDeletePost } as const;
};
