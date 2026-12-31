import { failureMessage, isUnauthorizedError } from '../api/mastodonClient.ts';
import type { TimelineState } from './useTimeline.ts';

/** notice は、自動の読み込みの失敗では出さない */
export const planFirstPageFailure = (
  state: TimelineState,
  isManualRefresh: boolean,
  error: unknown,
): Readonly<{ keepsTimeline: boolean; notice: string | undefined }> => {
  const keepsTimeline = state.status === 'success' && !isUnauthorizedError(error);
  return { keepsTimeline, notice: keepsTimeline && isManualRefresh ? failureMessage('更新', error) : undefined };
};

export const stateAfterFetchFailure = (
  prev: TimelineState,
  isLoadingMore: boolean,
  error: string,
): TimelineState => {
  if (isLoadingMore && prev.status === 'success') {
    return prev;
  }
  return { status: 'error', error };
};
