import { describe, expect, it, vi } from 'vitest';

import { failureMessage } from '../api/mastodonClient.ts';
import { createLatestToggle } from './latestToggle.ts';
import { likeActionLabel, repostActionLabel, toggleFailureMessage } from './toggleFailure.ts';

describe('toggleFailureMessage', () => {
  it('いいねの後の取り消しが失敗したら、取り消しの失敗として知らせる', async () => {
    const toggle = createLatestToggle<undefined>();
    const send = vi.fn(async (value: boolean) => {
      if (!value) throw new TypeError('Failed to fetch');
      return undefined;
    });
    const task = { apply: () => {}, revert: () => {}, send, commit: () => {} };

    const first = toggle('p1', true, task);
    const second = await toggle('p1', false, task);

    expect(toggleFailureMessage(await first, likeActionLabel, failureMessage)).toBe(
      'いいねの取り消しに失敗しました。もう一度お試しください。',
    );
    expect(toggleFailureMessage(second, likeActionLabel, failureMessage)).toBeUndefined();
  });

  it('リポストの失敗は、送った値の操作の名前にする', () => {
    const messageOf = (action: string) => action;

    expect(toggleFailureMessage({ kind: 'failed', value: true, error: null }, repostActionLabel, messageOf))
      .toBe('リポスト');
    expect(toggleFailureMessage({ kind: 'failed', value: false, error: null }, repostActionLabel, messageOf))
      .toBe('リポストの取り消し');
  });
});
