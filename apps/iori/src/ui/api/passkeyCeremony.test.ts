import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  PASSKEY_BLOCKED_MESSAGE,
  PASSKEY_CANCELLED_MESSAGE,
  passkeyRegistrationFailureMessage,
} from '../pages/passkeyUi.ts';
import { performPasskeyCeremony } from './passkeyCeremony.ts';

const rejection = () => Object.assign(new Error('not allowed'), { name: 'NotAllowedError' });

const failureAfter = async (activated: boolean, elapsedMs: number) => {
  vi.stubGlobal('navigator', { userActivation: { isActive: activated } });
  vi.useFakeTimers({ toFake: ['performance'] });
  const outcome = performPasskeyCeremony(() => {
    vi.advanceTimersByTime(elapsedMs);
    return Promise.reject(rejection());
  }).catch((error: unknown) => passkeyRegistrationFailureMessage(error));
  return outcome;
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('performPasskeyCeremony', () => {
  it('時間が経ってからの失敗は、取り消しとして伝える', async () => {
    expect(await failureAfter(true, 2000)).toBe(PASSKEY_CANCELLED_MESSAGE);
  });

  it('すぐの失敗と、ユーザー操作が無い状態の失敗は、もう一度押すように伝える', async () => {
    expect(await failureAfter(true, 10)).toBe(PASSKEY_BLOCKED_MESSAGE);
    expect(await failureAfter(false, 2000)).toBe(PASSKEY_BLOCKED_MESSAGE);
  });

  it('WebAuthn の呼び出しは、押下の処理の中で同期的に始める', () => {
    vi.stubGlobal('navigator', {});
    const ceremony = vi.fn(() => Promise.resolve('done'));

    void performPasskeyCeremony(ceremony);

    expect(ceremony).toHaveBeenCalledOnce();
  });
});
