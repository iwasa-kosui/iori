import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { findNode, hookEffects, render, resetHooks } from '../../testing/hookHarness.ts';
import { syncThisDevice } from '../api/pushResubscribe.ts';
import { PushSubscriptionSection } from './PushSubscriptionSection.tsx';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../testing/hookHarness.ts')).hookStubs,
}));
vi.mock('../api/pushResubscribe.ts', () => ({ syncThisDevice: vi.fn(), subscribeThisDevice: vi.fn() }));

const open = async () => {
  render(PushSubscriptionSection);
  hookEffects().forEach((effect) => effect());
  await new Promise((resolve) => setTimeout(resolve));
  const view = render(PushSubscriptionSection);
  return {
    enabled: findNode(view, ({ props }) => props.role === 'status') !== undefined,
    button: findNode(view, ({ props }) => props.type === 'button') !== undefined,
  };
};

describe('PushSubscriptionSection', () => {
  beforeEach(() => {
    resetHooks();
    const subscribedBrowser = {
      serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({}) } }) },
      userAgent: 'test',
    };
    vi.stubGlobal('navigator', subscribedBrowser);
    vi.stubGlobal('window', { PushManager: {}, matchMedia: () => ({ matches: false }) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('サーバーに登録できていれば有効と表示する', async () => {
    vi.mocked(syncThisDevice).mockResolvedValue('subscribed');

    expect(await open()).toEqual({ enabled: true, button: false });
  });

  it('ブラウザーの購読が残っていても、サーバーに自分の購読が無ければ有効にするボタンを出す', async () => {
    vi.mocked(syncThisDevice).mockResolvedValue('notSubscribed');

    expect(await open()).toEqual({ enabled: false, button: true });
  });

  it('登録し直せなければ、有効と表示せずボタンを出す', async () => {
    vi.mocked(syncThisDevice).mockRejectedValue(new Error('offline'));

    expect(await open()).toEqual({ enabled: false, button: true });
  });
});
