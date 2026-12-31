import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { blueskyItem } from '../../testing/screenApi.ts';
import type { PostChange } from '../hooks/postChange.ts';
import { createPostChangeLog } from './postChanges.ts';

const status = (id: string, favourited = false) => ({ id, reblog: null, favourited }) as Status;
const like = (postId: string) => ({
  kind: 'statusUpdated',
  postId,
  update: (current: Status): Status => ({ ...current, favourited: true }),
} as const);

describe('取得の間の操作を、応答に反映し直す', () => {
  it('取得を始めた後にいいねした投稿は、古い応答でもいいね済みにする', () => {
    let now = 100_000;
    const log = createPostChangeLog(() => now);
    now += 500;
    log.record(like('p1'));

    expect(log.replayOnStatuses([status('p1'), status('p2')], 100_000)).toEqual([status('p1', true), status('p2')]);
  });

  it('取得の間に削除した投稿は、応答に残っていても一覧に足さない', () => {
    const log = createPostChangeLog(() => 100_000);
    log.record({ kind: 'statusRemoved', postId: 'p1' });

    expect(log.replayOnStatuses([status('p1'), status('p2')], 100_000)).toEqual([status('p2')]);
  });

  it('取得よりずっと前の操作は反映し直さず、サーバーの値に従う', () => {
    let now = 100_000;
    const log = createPostChangeLog(() => now);
    log.record(like('p1'));
    now += 60_000;

    expect(log.replayOnStatuses([status('p1')], now)).toEqual([status('p1')]);
  });
});

describe('逆の操作をしたとき', () => {
  const by = (id: string, accountId: string, reblog: Status | null = null) =>
    ({ id, reblog, account: { id: accountId }, reblogged: true, reblogs_count: 1 }) as Status;
  const original = by('p1', 'author');
  const ownRepost = by('r1', 'me', original);
  const recorded = (...changes: readonly PostChange[]) => {
    const log = createPostChangeLog(() => 100_000);
    changes.forEach(log.record);
    return log;
  };
  const undone: PostChange = { kind: 'repostUndone', original: { ...original, reblogged: false } };

  it('リポストし直したら、前の取り消しで新しい行を外さない', () => {
    const log = recorded(undone, { kind: 'repostMade', postId: 'p1' });

    expect(log.replayOnStatuses([ownRepost, original], 100_000, 'me')).toEqual([ownRepost, original]);
  });

  it('ほかの投稿をリポストしても、取り消しの記録を残す', () => {
    const log = recorded(undone, { kind: 'repostMade', postId: 'p2' });

    expect(log.replayOnStatuses([ownRepost, original], 100_000, 'me').map(({ id }) => id)).toEqual(['p1']);
  });

  it.each(['mute', 'block'] as const)('%s を解除したら、その人の投稿を外さない', (reason) => {
    const log = recorded(
      { kind: 'accountHidden', accountId: 'author', by: reason },
      { kind: 'accountShown', accountId: 'author', by: reason },
    );

    expect(log.replayOnStatuses([original], 100_000)).toEqual([original]);
  });

  it('ミュートとブロックの片方だけを解除しても、投稿を外したままにする', () => {
    const log = recorded(
      { kind: 'accountHidden', accountId: 'author', by: 'mute' },
      { kind: 'accountHidden', accountId: 'author', by: 'block' },
      { kind: 'accountShown', accountId: 'author', by: 'block' },
    );

    expect(log.replayOnStatuses([original], 100_000)).toEqual([]);
  });

  it('Bluesky の人のミュートを解除したら、その人の投稿を外さない', () => {
    const { authorDid: did } = blueskyItem;
    const hidden: PostChange = { kind: 'blueskyActorHidden', did, by: 'mute' };

    expect(recorded(hidden).replayOnBlueskyItems([blueskyItem], 100_000)).toEqual([]);
    expect(
      recorded(hidden, { kind: 'blueskyActorShown', did, by: 'mute' }).replayOnBlueskyItems([blueskyItem], 100_000),
    ).toEqual([blueskyItem]);
  });
});
