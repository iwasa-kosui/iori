export const isPasskeyCancellation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'name' in error
  && (error.name === 'NotAllowedError' || error.name === 'AbortError');

// ブラウザがユーザー操作を理由に拒むときは、利用者が取り消せる速さより早く失敗する
const BLOCKED_WITHIN_MS = 300;

export class PasskeyInterruptedError extends Error {
  readonly reason: 'cancelled' | 'blocked';

  constructor(reason: 'cancelled' | 'blocked') {
    super(`The passkey operation was ${reason}.`);
    this.name = 'PasskeyInterruptedError';
    this.reason = reason;
  }
}

export const performPasskeyCeremony = async <T>(ceremony: () => Promise<T>): Promise<T> => {
  const activated = navigator.userActivation?.isActive ?? true;
  const startedAt = performance.now();
  try {
    // ユーザー操作の扱いを保つため、この呼び出しより前に await を置かない
    return await ceremony();
  } catch (error) {
    if (!isPasskeyCancellation(error)) throw error;
    const blocked = !activated || performance.now() - startedAt < BLOCKED_WITHIN_MS;
    throw new PasskeyInterruptedError(blocked ? 'blocked' : 'cancelled');
  }
};
