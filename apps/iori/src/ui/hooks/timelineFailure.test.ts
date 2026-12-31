import { describe, expect, it } from 'vitest';

import { planFirstPageFailure, stateAfterFetchFailure } from './timelineFailure.ts';
import type { TimelineData, TimelineState } from './useTimeline.ts';

const successState = (): TimelineState => ({
  status: 'success',
  data: {
    statuses: [{ id: 'status-1' }, { id: 'status-2' }],
  } as unknown as TimelineData,
});

describe('stateAfterFetchFailure', () => {
  it('keeps the success state and its statuses when loading more fails', () => {
    const prev = successState();

    const next = stateAfterFetchFailure(prev, true, 'HTTP 500');

    expect(next).toBe(prev);
    expect(next.status === 'success' && next.data.statuses).toHaveLength(2);
  });

  it('becomes error when the initial load fails', () => {
    const next = stateAfterFetchFailure({ status: 'loading' }, false, 'HTTP 500');

    expect(next).toEqual({ status: 'error', error: 'HTTP 500' });
  });

  it('becomes error when reloading fails even if the previous state is success', () => {
    const next = stateAfterFetchFailure(successState(), false, 'HTTP 401');

    expect(next).toEqual({ status: 'error', error: 'HTTP 401' });
  });

  it('becomes error when loading more fails while the previous state is loading', () => {
    const next = stateAfterFetchFailure({ status: 'loading' }, true, 'HTTP 500');

    expect(next).toEqual({ status: 'error', error: 'HTTP 500' });
  });
});

describe('planFirstPageFailure', () => {
  const apiError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

  it.each([
    ['429', apiError(429)],
    ['503', apiError(503)],
    ['通信エラー', new TypeError('Failed to fetch')],
  ])('更新が %s で失敗しても、読み込み済みのタイムラインを残して知らせる', (_name, error) => {
    expect(planFirstPageFailure(successState(), true, error)).toEqual({
      keepsTimeline: true,
      notice: '更新に失敗しました。もう一度お試しください。',
    });
  });

  it('自動の読み込みの失敗では、タイムラインを残し、知らせない', () => {
    expect(planFirstPageFailure(successState(), false, apiError(503))).toEqual({
      keepsTimeline: true,
      notice: undefined,
    });
  });

  it('401 と、まだ何も表示していないときの失敗では、タイムラインを残さない', () => {
    const dropped = { keepsTimeline: false, notice: undefined };

    expect(planFirstPageFailure(successState(), true, apiError(401))).toEqual(dropped);
    expect(planFirstPageFailure({ status: 'loading' }, false, apiError(503))).toEqual(dropped);
  });
});
