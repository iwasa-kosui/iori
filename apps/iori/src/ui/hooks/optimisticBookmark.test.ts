import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { updateStatusesByPostId } from '../api/status.ts';
import { createLatestToggle } from './latestToggle.ts';
import { runOptimisticBookmark } from './optimisticBookmark.ts';

const status = (id: string, overrides: Partial<Status> = {}): Status =>
  ({
    id,
    reblog: null,
    favourited: false,
    reblogged: false,
    bookmarked: false,
    ...overrides,
  }) as Status;

const createList = (initial: readonly Status[]) => {
  let current = initial;
  return {
    get: () => current,
    update: (postId: string, updater: (status: Status) => Status) => {
      current = updateStatusesByPostId(current, postId, updater);
    },
  };
};

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('runOptimisticBookmark', () => {
  const unused = () => Promise.reject(new Error('呼ばれないはずの送信'));

  it('応答を待たずに表示を変え、応答からはブックマークだけを受け取る', async () => {
    const timeline = createList([status('p1')]);
    const response = deferred<Status>();

    const running = runOptimisticBookmark({
      postId: 'p1',
      bookmarked: true,
      bookmark: () => response.promise,
      unbookmark: unused,
      updateTimelineItem: timeline.update,
    });
    expect(timeline.get()[0]?.bookmarked).toBe(true);

    timeline.update('p1', (current) => ({ ...current, favourited: true, favourites_count: 1 }));
    response.resolve(status('p1', { bookmarked: true, favourited: false, favourites_count: 0 }));
    await running;

    expect(timeline.get()[0]).toMatchObject({ bookmarked: true, favourited: true, favourites_count: 1 });
  });

  it('失敗したら、一覧とスレッドの両方を元に戻し、送れなかった操作を返す', async () => {
    const boost = status('r1', { bookmarked: true, reblog: status('p1', { bookmarked: true }) });
    const timeline = createList([boost]);
    const thread = createList([status('p1', { bookmarked: true })]);
    const failure = new Error('network');

    const running = runOptimisticBookmark({
      postId: 'p1',
      bookmarked: false,
      bookmark: unused,
      unbookmark: () => Promise.reject(failure),
      updateTimelineItem: timeline.update,
      updateThreadPost: thread.update,
    });
    expect(timeline.get()[0]?.reblog?.bookmarked).toBe(false);

    await expect(running).resolves.toEqual({ kind: 'failed', value: false, error: failure });
    expect(timeline.get()[0]).toEqual(boost);
    expect(thread.get()[0]?.bookmarked).toBe(true);
  });

  it('別の画面から続けて押しても、送信は1つずつで、最後に押した値になる', async () => {
    const home = createList([status('p1')]);
    const likes = createList([status('p1', { bookmarked: true })]);
    const first = deferred<Status>();
    const toggle = createLatestToggle<Status>();
    const sent: string[] = [];
    const requests = {
      bookmark: () => {
        sent.push('bookmark');
        return first.promise;
      },
      unbookmark: async () => {
        sent.push('unbookmark');
        return status('p1', { bookmarked: false });
      },
    };

    const running = runOptimisticBookmark({
      postId: 'p1',
      bookmarked: true,
      ...requests,
      updateTimelineItem: home.update,
      toggle,
    });
    await runOptimisticBookmark({
      postId: 'p1',
      bookmarked: false,
      ...requests,
      updateTimelineItem: likes.update,
      toggle,
    });
    expect(sent).toEqual(['bookmark']);
    first.resolve(status('p1', { bookmarked: true }));
    await running;

    expect(sent).toEqual(['bookmark', 'unbookmark']);
    expect(likes.get()[0]?.bookmarked).toBe(false);
  });
});
