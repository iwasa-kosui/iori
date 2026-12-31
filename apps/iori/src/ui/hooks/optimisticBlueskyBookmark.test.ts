import { describe, expect, it } from 'vitest';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { createLatestToggle } from './latestToggle.ts';
import { runOptimisticBlueskyBookmark, withBlueskyBookmarked } from './optimisticBlueskyBookmark.ts';

const item = (feedItemId: string, uri: string, bookmarked: boolean): IoriBlueskyTimelineItemBody =>
  ({ feedItemId, uri, bookmarked }) as IoriBlueskyTimelineItemBody;

const POST = 'at://did:plc:a/app.bsky.feed.post/1';
const OTHER = 'at://did:plc:a/app.bsky.feed.post/2';

const createItems = (initial: readonly IoriBlueskyTimelineItemBody[]) => {
  let current = initial;
  return {
    get: () => current,
    update: (updater: (items: readonly IoriBlueskyTimelineItemBody[]) => readonly IoriBlueskyTimelineItemBody[]) => {
      current = updater(current);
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

describe('withBlueskyBookmarked', () => {
  it('同じ uri の通常の行と repost の行をすべて変え、別の uri の行は変えない', () => {
    const items = [
      item('plain', POST, false),
      item(`${POST}#repost:did:plc:b`, POST, false),
      item('other', OTHER, false),
    ];

    const result = withBlueskyBookmarked(items, POST, true);

    expect(result.map((entry) => [entry.feedItemId, entry.bookmarked])).toEqual([
      ['plain', true],
      [`${POST}#repost:did:plc:b`, true],
      ['other', false],
    ]);
    expect(result[2]).toBe(items[2]);
  });

  it('すでに同じ値の行は同じオブジェクトのまま返す', () => {
    const items = [item('plain', POST, true)];

    expect(withBlueskyBookmarked(items, POST, true)[0]).toBe(items[0]);
  });
});

describe('runOptimisticBlueskyBookmark', () => {
  const unused = () => Promise.reject(new Error('呼ばれないはずの送信'));

  it('押した時点で同じ uri のすべての行を変え、成功したらサーバーの結果で確定する', async () => {
    const list = createItems([
      item('plain', POST, false),
      item(`${POST}#repost:did:plc:b`, POST, false),
      item('o', OTHER, false),
    ]);
    const pending = deferred<{ bookmarked: boolean }>();

    const done = runOptimisticBlueskyBookmark({
      uri: POST,
      bookmarked: true,
      bookmark: () => pending.promise,
      unbookmark: unused,
      updateItems: list.update,
    });
    expect(list.get().map((entry) => entry.bookmarked)).toEqual([true, true, false]);

    pending.resolve({ bookmarked: true });
    await done;

    expect(list.get().map((entry) => entry.bookmarked)).toEqual([true, true, false]);
  });

  it('外す操作でも、一覧から項目を消さずにメニューの状態だけを変える', async () => {
    const list = createItems([item('plain', POST, true)]);

    await runOptimisticBlueskyBookmark({
      uri: POST,
      bookmarked: false,
      bookmark: unused,
      unbookmark: async () => ({ bookmarked: false }),
      updateItems: list.update,
    });

    expect(list.get().map((entry) => [entry.feedItemId, entry.bookmarked])).toEqual([['plain', false]]);
  });

  it('失敗したら押す前の表示に戻し、送れなかった操作を返す', async () => {
    const list = createItems([item('plain', POST, true), item('repost', POST, true), item('o', OTHER, false)]);
    const failure = new Error('502');

    await expect(runOptimisticBlueskyBookmark({
      uri: POST,
      bookmarked: false,
      bookmark: unused,
      unbookmark: () => Promise.reject(failure),
      updateItems: list.update,
    })).resolves.toEqual({ kind: 'failed', value: false, error: failure });

    expect(list.get().map((entry) => entry.bookmarked)).toEqual([true, true, false]);
  });

  it('送信中にもう一度押したら、応答を待ってから逆の操作を送る', async () => {
    const list = createItems([item('plain', POST, false)]);
    const first = deferred<{ bookmarked: boolean }>();
    const sent: string[] = [];
    const task = {
      uri: POST,
      bookmark: () => {
        sent.push('bookmark');
        return first.promise;
      },
      unbookmark: async () => {
        sent.push('unbookmark');
        return { bookmarked: false };
      },
      updateItems: list.update,
      toggle: createLatestToggle<{ bookmarked: boolean }>(),
    };

    const running = runOptimisticBlueskyBookmark({ ...task, bookmarked: true });
    await runOptimisticBlueskyBookmark({ ...task, bookmarked: false });
    expect(sent).toEqual(['bookmark']);
    first.resolve({ bookmarked: true });
    await running;

    expect(sent).toEqual(['bookmark', 'unbookmark']);
    expect(list.get()[0]?.bookmarked).toBe(false);
  });
});
