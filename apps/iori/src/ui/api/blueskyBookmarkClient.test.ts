import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  blueskyBookmarkFailureMessage,
  bookmarkBlueskyPostByUri,
  unbookmarkBlueskyPost,
} from './blueskyBookmarkClient.ts';

describe('blueskyBookmarkFailureMessage', () => {
  const apiError = (message: string, status: number) => Object.assign(new Error(message), { status });

  it('ブックマークを使えないときは、アプリパスワードの案内にする', () => {
    expect(blueskyBookmarkFailureMessage('ブックマーク', apiError('Bluesky bookmarks unavailable', 502))).toBe(
      'Bluesky のブックマークを使えませんでした。アプリパスワードでは使えない可能性があります',
    );
  });

  it('ログイン切れは、既存の Bluesky の失敗の文言にする', () => {
    expect(blueskyBookmarkFailureMessage('ブックマーク', apiError('Bluesky login failed', 502))).toBe(
      'Bluesky にログインできないため、操作できませんでした。',
    );
  });

  it('409 は連携が無効という文言にする', () => {
    expect(blueskyBookmarkFailureMessage('ブックマーク', apiError('Bluesky timeline is disabled', 409))).toBe(
      'Bluesky 連携が無効です',
    );
  });

  it('それ以外は既存の失敗の文言にする', () => {
    expect(blueskyBookmarkFailureMessage('ブックマーク', apiError('Bluesky request failed', 502))).toBe(
      'ブックマークに失敗しました。もう一度お試しください。',
    );
    expect(blueskyBookmarkFailureMessage('ブックマーク', new TypeError('fetch failed'))).toBe(
      'ブックマークに失敗しました。もう一度お試しください。',
    );
  });
});

describe('Bluesky のブックマークの送信', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ページを離れても、ブラウザーに送信を破棄させない', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ bookmarked: true }));
    vi.stubGlobal('fetch', fetchMock);

    await bookmarkBlueskyPostByUri('at://did:plc:a/app.bsky.feed.post/1');
    await unbookmarkBlueskyPost('item-1');

    expect(fetchMock.mock.calls.map(([, init]) => init.keepalive)).toEqual([true, true]);
  });
});
