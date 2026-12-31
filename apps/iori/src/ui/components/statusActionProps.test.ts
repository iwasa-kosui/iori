import { describe, expect, it } from 'vitest';

import { likeRepostActionProps, statusActionProps, type StatusActions } from './statusActionProps.ts';

const actions: StatusActions = {
  like: async () => {},
  undoLike: async () => {},
  bookmarkPost: async () => {},
  undoBookmarkPost: async () => {},
  repost: async () => {},
  undoRepost: async () => {},
  vote: async () => {},
};

describe('statusActionProps', () => {
  it('操作を投稿の部品の名前に対応させる', () => {
    expect(statusActionProps(actions)).toEqual({
      onLike: actions.like,
      onUndoLike: actions.undoLike,
      onBookmark: actions.bookmarkPost,
      onUndoBookmark: actions.undoBookmarkPost,
      onRepost: actions.repost,
      onUndoRepost: actions.undoRepost,
      onVote: actions.vote,
    });
  });

  it('操作できない人には何も渡さない', () => {
    expect(statusActionProps(undefined)).toEqual({});
    expect(likeRepostActionProps(undefined)).toEqual({});
  });
});

describe('likeRepostActionProps', () => {
  it('いいねとリポストだけを渡す', () => {
    expect(Object.keys(likeRepostActionProps(actions))).toEqual(['onLike', 'onUndoLike', 'onRepost', 'onUndoRepost']);
  });
});
