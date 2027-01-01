import { describe, expect, it } from 'vitest';

import { blueskyItem, localStatus, remoteAccount } from '../../testing/screenApi.ts';
import { KnownContent } from './knownContent.ts';

const statusOf = (index: number) => ({ ...localStatus, id: `post-${index}` });

describe('一覧で押した投稿とアカウント', () => {
  it('リポストは、元の投稿と元の投稿者を残す', () => {
    const original = { ...statusOf(1), account: remoteAccount };
    const known = KnownContent.withStatus(KnownContent.empty, { ...statusOf(2), reblog: original });

    expect([...known.statuses.keys()]).toEqual(['post-1']);
    expect(known.profiles.get('/remote-users/account-2')?.name).toBe('ボブ');
  });

  it('Bluesky の投稿者は、投稿のリンクと同じパスで探せる', () => {
    const known = KnownContent.withBlueskyItem(KnownContent.empty, blueskyItem);

    expect(known.profiles.get('/bluesky/profile/did%3Aplc%3Aauthor')?.name).toBe('キャロル');
  });

  it('画像の URL が安全でなければ、出さない', () => {
    const known = KnownContent.withAccount(KnownContent.empty, { ...remoteAccount, avatar: 'javascript:alert(1)' });

    expect(known.profiles.get('/remote-users/account-2')?.avatarUrl).toBeUndefined();
  });

  it('古いものから捨てて、50件まで残す', () => {
    const known = Array.from({ length: 60 }, (_, index) => statusOf(index)).reduce(
      KnownContent.withStatus,
      KnownContent.empty,
    );

    expect(known.statuses.size).toBe(50);
    expect(known.statuses.has('post-9')).toBe(false);
    expect(known.statuses.has('post-59')).toBe(true);
  });

  it('消した投稿は出さず、いいねは反映する', () => {
    const known = KnownContent.withStatus(KnownContent.withStatus(KnownContent.empty, statusOf(1)), statusOf(2));
    const removed = KnownContent.changePosts(known, { kind: 'statusRemoved', postId: 'post-1' });
    const liked = KnownContent.changePosts(removed, {
      kind: 'statusUpdated',
      postId: 'post-2',
      update: (status) => ({ ...status, favourited: true }),
    });

    expect([...liked.statuses.values()].map(({ id, favourited }) => [id, favourited])).toEqual([['post-2', true]]);
  });
});
