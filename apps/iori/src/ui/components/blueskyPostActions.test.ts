import { describe, expect, it } from 'vitest';

import { blueskyItemActionProps, type BlueskyPostActions } from './blueskyPostActions.ts';

const actions = (overrides: Partial<BlueskyPostActions> = {}): BlueskyPostActions => ({
  onReply: () => {},
  onLike: () => {},
  onUndoLike: () => {},
  onRepost: () => {},
  onUndoRepost: () => {},
  ...overrides,
});

describe('blueskyItemActionProps', () => {
  it('操作できるものだけを投稿の部品に渡す', () => {
    const given = actions();

    expect(blueskyItemActionProps(given)).toEqual({
      onReply: given.onReply,
      onLike: given.onLike,
      onUndoLike: given.onUndoLike,
      onRepost: given.onRepost,
      onUndoRepost: given.onUndoRepost,
    });
    expect(blueskyItemActionProps(undefined)).toEqual({});
  });
});
