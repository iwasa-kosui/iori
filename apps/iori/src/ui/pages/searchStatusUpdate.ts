import type { SearchStatusesResult, TimelineSummary } from '../api/mastodonClient.ts';
import { PostChange } from '../hooks/postChange.ts';

export type SearchSummary = Readonly<{ result: TimelineSummary; target: string }>;

export const changeSearchedPosts = (
  searched: SearchStatusesResult | null,
  change: PostChange,
): SearchStatusesResult | null => {
  if (searched === null) return null;
  const statuses = PostChange.applyToStatuses(searched.statuses, change);
  return statuses === searched.statuses ? searched : { ...searched, statuses: [...statuses] };
};

export const changeSummaryPosts = (summary: SearchSummary | null, change: PostChange): SearchSummary | null => {
  if (summary === null) return null;
  const { citations } = summary.result;
  const changed = citations.flatMap((citation) => {
    const [status] = PostChange.applyToStatuses([citation.status], change);
    if (status === undefined) return [];
    return [status === citation.status ? citation : { ...citation, status }];
  });
  const isSame = changed.length === citations.length
    && changed.every((citation, index) => citation === citations[index]);
  return isSame ? summary : { ...summary, result: { ...summary.result, citations: changed } };
};
