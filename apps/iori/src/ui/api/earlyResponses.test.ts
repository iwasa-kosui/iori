import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchWithEarly, keepEarlyResponse } from './earlyResponses.ts';
import { favourite } from './mastodonClient.ts';

const URL_OF_LIKES = '/api/v1/favourites';

describe('先読みした応答と、投稿への操作', () => {
  let finishLike: () => void;

  beforeEach(() => {
    vi.stubGlobal('fetch', (url: string) =>
      url === URL_OF_LIKES
        ? Promise.resolve(Response.json('新しい一覧'))
        : new Promise((resolve) => (finishLike = () => resolve(Response.json({})))));
  });
  afterEach(() => vi.unstubAllGlobals());

  const prefetch = () => keepEarlyResponse(URL_OF_LIKES, Promise.resolve(Response.json('先読みの一覧')));
  const open = async () => await (await fetchWithEarly(URL_OF_LIKES)).json();

  it('操作が無ければ、先読みを1回だけ使う', async () => {
    prefetch();

    expect([await open(), await open()]).toEqual(['先読みの一覧', '新しい一覧']);
  });

  it('先読みの後に操作したら、取得し直す', async () => {
    prefetch();
    const liking = favourite('p1');

    expect(await open()).toBe('新しい一覧');
    finishLike();
    await liking;
  });

  it.each(['操作の送信中', '操作の完了後'])('送信中に始まった先読みは、%sに開いても使わない', async (moment) => {
    const liking = favourite('p1');
    prefetch();
    if (moment === '操作の完了後') {
      finishLike();
      await liking;
    }

    expect(await open()).toBe('新しい一覧');
    finishLike();
    await liking;
  });

  it('操作が終わった後の先読みは使う', async () => {
    const liking = favourite('p1');
    finishLike();
    await liking;
    prefetch();

    expect(await open()).toBe('先読みの一覧');
  });
});
