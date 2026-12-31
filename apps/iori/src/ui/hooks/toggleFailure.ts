import type { ToggleOutcome } from './latestToggle.ts';

export const likeActionLabel = (value: boolean): string => value ? 'いいね' : 'いいねの取り消し';

export const repostActionLabel = (value: boolean): string => value ? 'リポスト' : 'リポストの取り消し';

export const bookmarkActionLabel = (value: boolean): string => value ? 'ブックマーク' : 'ブックマークの削除';

/** 最初に押した操作ではなく、送信に失敗した操作の名前で文面を作る */
export const toggleFailureMessage = (
  outcome: ToggleOutcome,
  labelOf: (value: boolean) => string,
  messageOf: (action: string, error: unknown) => string,
): string | undefined => outcome.kind === 'failed' ? messageOf(labelOf(outcome.value), outcome.error) : undefined;
