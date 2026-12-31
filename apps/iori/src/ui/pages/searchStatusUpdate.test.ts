import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { SearchStatusesResult, TimelineSummary } from '../api/mastodonClient.ts';
import type { PostChange } from '../hooks/postChange.ts';
import { changeSearchedPosts, changeSummaryPosts, type SearchSummary } from './searchStatusUpdate.ts';

const post = (id: string, reblog: Status | null = null) => ({ id, reblog }) as unknown as Status;
const favourited = (status: Status): Status => ({ ...status, favourited: true });

const like = (postId: string): PostChange => ({ kind: 'statusUpdated', postId, update: favourited });

const searched = (statuses: readonly Status[]) =>
  ({
    statuses: [...statuses],
    terms: { original: ['a'], expanded: [] },
    dropped_original: [],
    expansion: 'ok',
  }) as unknown as SearchStatusesResult;

const summaryOf = (statuses: readonly Status[]): SearchSummary => ({
  target: 'a',
  result: {
    summary: '要約',
    citations: statuses.map((status, index) => ({ n: index + 1, status })),
    remaining_today: 3,
  } as unknown as TimelineSummary,
});

describe('changeSearchedPosts', () => {
  it('id が一致する検索結果だけに updater を適用し、ほかの項目は残す', () => {
    const result = changeSearchedPosts(searched([post('p1'), post('p2')]), like('p2'));

    expect(result?.statuses).toEqual([post('p1'), { ...post('p2'), favourited: true }]);
    expect(result?.terms).toEqual({ original: ['a'], expanded: [] });
    expect(result?.expansion).toBe('ok');
  });
});

describe('changeSummaryPosts', () => {
  it('id が一致する引用だけに updater を適用し、番号とほかの項目は残す', () => {
    const result = changeSummaryPosts(summaryOf([post('p1'), post('p2')]), like('p1'));

    expect(result?.result.citations).toEqual([
      { n: 1, status: { ...post('p1'), favourited: true } },
      { n: 2, status: post('p2') },
    ]);
    expect(result?.result.summary).toBe('要約');
    expect(result?.result.remaining_today).toBe(3);
    expect(result?.target).toBe('a');
  });

  it('削除した投稿の引用を外し、ほかの引用の番号は変えない', () => {
    const result = changeSummaryPosts(summaryOf([post('p1'), post('p2')]), { kind: 'statusRemoved', postId: 'p1' });

    expect(result?.result.citations.map(({ n }) => n)).toEqual([2]);
  });
});
