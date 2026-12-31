import { describe, expect, it } from 'vitest';

import type { PostWithAuthor } from '../../domain/post/post.ts';
import { ITEM_ATTRIBUTE, POST_ATTRIBUTE } from '../keyboard/attributes.ts';
import { postToStatus } from '../legacyConversion.ts';
import { PostView } from './PostView.tsx';

const post = postToStatus({
  type: 'local',
  postId: 'post-1',
  actorId: 'actor-1',
  userId: 'user-1',
  username: 'alice',
  content: '<p>本文です</p>',
  createdAt: Date.parse('2026-01-02T03:04:05.000Z'),
  logoUri: undefined,
  liked: false,
  reposted: false,
  inReplyToUri: null,
  summary: null,
  sensitive: false,
  images: [],
  likeCount: 0,
  repostCount: 0,
  reactions: [],
  linkPreviews: [],
} as unknown as PostWithAuthor);

describe('PostView のキーボード操作の印', () => {
  it('リポストの行には、行の id と、中の投稿の id を付ける', () => {
    const row = PostView({ status: { ...post, id: 'repost-1', reblog: post } }) as unknown as Readonly<
      { props: Readonly<Record<string, unknown>> }
    >;

    expect(row.props).toMatchObject({ [ITEM_ATTRIBUTE]: 'repost-1', [POST_ATTRIBUTE]: 'post-1' });
  });
});
