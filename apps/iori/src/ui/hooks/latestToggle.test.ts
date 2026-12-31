import { describe, expect, it, vi } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { createLatestToggle } from './latestToggle.ts';
import { runOptimisticBlueskyLike } from './optimisticBlueskyLike.ts';
import { runOptimisticFavourite } from './optimisticFavourite.ts';
import { runOptimisticRepost } from './optimisticRepost.ts';

const status = (overrides: Partial<Status> = {}): Status =>
  ({
    id: 'p1',
    reblog: null,
    favourited: false,
    reblogged: false,
    favourites_count: 2,
    reblogs_count: 2,
    ...overrides,
  }) as Status;

const holder = <T>(initial: T) => {
  let current = initial;
  return {
    get: () => current,
    set: (next: T) => {
      current = next;
    },
  };
};

/** 応答する順番をテストが決める要求 */
const requests = <T>() => {
  const sent: Array<Readonly<{ value: boolean; resolve: (result: T) => void; reject: (error: unknown) => void }>> = [];
  const request = (value: boolean) =>
    vi.fn(() =>
      new Promise<T>((resolve, reject) => {
        sent.push({ value, resolve, reject });
      })
    );
  return { sent, on: request(true), off: request(false) };
};

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const favourite = () => {
  const timeline = holder(status());
  const api = requests<Status>();
  const toggle = createLatestToggle();
  const press = (favourited: boolean) =>
    runOptimisticFavourite({
      postId: 'p1',
      favourited,
      request: favourited ? api.on : api.off,
      reverseRequest: favourited ? api.off : api.on,
      updateTimelineItem: (_id, updater) => timeline.set(updater(timeline.get())),
      toggle,
    });
  return { timeline, api, press };
};

const server = (favourited: boolean) => status({ favourited, favourites_count: favourited ? 3 : 2 });

describe('いいねの連打', () => {
  it('送信中の操作もすぐ画面に出し、最後の指定を送る', async () => {
    const { timeline, api, press } = favourite();

    const first = press(true);
    void press(false);

    expect(timeline.get()).toMatchObject({ favourited: false, favourites_count: 2 });
    expect(api.sent.map((request) => request.value)).toEqual([true]);
    api.sent[0]!.resolve(server(true));
    await settle();
    expect(timeline.get().favourited).toBe(false);
    api.sent[1]!.resolve(server(false));
    await first;

    expect(api.sent.map((request) => request.value)).toEqual([true, false]);
    expect(timeline.get()).toMatchObject({ favourited: false, favourites_count: 2 });
  });

  it('元の指定に戻っていれば、送り直さない', async () => {
    const { timeline, api, press } = favourite();

    const first = press(true);
    void press(false);
    void press(true);
    api.sent[0]!.resolve(server(true));
    await first;

    expect(api.sent).toHaveLength(1);
    expect(timeline.get()).toMatchObject({ favourited: true, favourites_count: 3 });
  });

  it('送り直しが失敗したら、サーバーが受け付けた状態に戻す', async () => {
    const { timeline, api, press } = favourite();

    const first = press(true);
    void press(false);
    api.sent[0]!.resolve(server(true));
    await settle();
    api.sent[1]!.reject(new Error('network'));

    await expect(first).rejects.toThrow('network');
    expect(timeline.get()).toMatchObject({ favourited: true, favourites_count: 3 });
  });

  it('失敗したら元の表示に戻し、次の操作を受け付ける', async () => {
    const { timeline, api, press } = favourite();

    const first = press(true);
    api.sent[0]!.reject(new Error('network'));
    await expect(first).rejects.toThrow('network');

    expect(timeline.get()).toMatchObject({ favourited: false, favourites_count: 2 });
    void press(true);
    expect(api.sent).toHaveLength(2);
  });
});

describe('リポスト', () => {
  const repost = () => {
    const timeline = holder(status());
    const api = requests<Status>();
    const refreshTimeline = vi.fn(async () => {});
    const onRepostUndone = vi.fn();
    const toggle = createLatestToggle();
    const press = (reposted: boolean) =>
      runOptimisticRepost({
        postId: 'p1',
        reposted,
        reblog: api.on,
        unreblog: api.off,
        updateTimelineItem: (_id, updater) => timeline.set(updater(timeline.get())),
        refreshTimeline,
        onRepostUndone,
        toggle,
      });
    return { timeline, api, press, refreshTimeline, onRepostUndone };
  };

  it('応答を待たずに表示を切り替え、失敗したら戻す', async () => {
    const { timeline, api, press } = repost();

    const running = press(true);
    expect(timeline.get()).toMatchObject({ reblogged: true, reblogs_count: 3 });
    api.sent[0]!.reject(new Error('network'));

    await expect(running).rejects.toThrow('network');
    expect(timeline.get()).toMatchObject({ reblogged: false, reblogs_count: 2 });
  });

  it('連打しても最後の指定に収束し、途中の結果は反映しない', async () => {
    const { timeline, api, press, refreshTimeline, onRepostUndone } = repost();

    const first = press(true);
    void press(false);
    const boost = status({ id: 'b1', reblog: status({ reblogged: true, reblogs_count: 3 }) });
    api.sent[0]!.resolve(boost);
    await settle();
    expect(refreshTimeline).not.toHaveBeenCalled();
    api.sent[1]!.resolve(status());
    await first;

    expect(timeline.get()).toMatchObject({ reblogged: false, reblogs_count: 2 });
    expect(onRepostUndone).toHaveBeenCalledOnce();
  });
});

describe('Bluesky のいいねの連打', () => {
  it('最後の指定を送り、その状態で終わる', async () => {
    const list = holder<readonly IoriBlueskyTimelineItemBody[]>([
      { feedItemId: 'f1', uri: 'at://a/1', liked: false } as IoriBlueskyTimelineItemBody,
    ]);
    const api = requests<{ liked: boolean }>();
    const toggle = createLatestToggle();
    const press = (liked: boolean) =>
      runOptimisticBlueskyLike({
        feedItemId: 'f1',
        uri: 'at://a/1',
        liked,
        request: liked ? api.on : api.off,
        reverseRequest: liked ? api.off : api.on,
        updateItems: (updater) => list.set(updater(list.get())),
        toggle,
      });

    const first = press(true);
    void press(false);
    api.sent[0]!.resolve({ liked: true });
    await settle();
    expect(list.get()[0]!.liked).toBe(false);
    api.sent[1]!.resolve({ liked: false });
    await first;

    expect(list.get()[0]!.liked).toBe(false);
    expect(api.sent.map((request) => request.value)).toEqual([true, false]);
  });
});
