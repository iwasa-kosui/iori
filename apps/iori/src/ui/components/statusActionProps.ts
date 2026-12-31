import type { UsePostActionsReturn } from '../hooks/usePostActions.ts';

export type StatusActions = Pick<
  UsePostActionsReturn,
  'like' | 'undoLike' | 'bookmarkPost' | 'undoBookmarkPost' | 'repost' | 'undoRepost' | 'vote'
>;

export const statusActionProps = (actions: StatusActions | undefined) =>
  actions === undefined ? {} : {
    onLike: actions.like,
    onUndoLike: actions.undoLike,
    onBookmark: actions.bookmarkPost,
    onUndoBookmark: actions.undoBookmarkPost,
    onRepost: actions.repost,
    onUndoRepost: actions.undoRepost,
    onVote: actions.vote,
  };

export const likeRepostActionProps = (actions: StatusActions | undefined) =>
  actions === undefined ? {} : {
    onLike: actions.like,
    onUndoLike: actions.undoLike,
    onRepost: actions.repost,
    onUndoRepost: actions.undoRepost,
  };
