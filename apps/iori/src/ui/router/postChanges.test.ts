import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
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
