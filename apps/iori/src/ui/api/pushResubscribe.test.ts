import { afterEach, describe, expect, it, vi } from 'vitest';

import { resubscribeThisDevice } from './pushResubscribe.ts';

const subscription = { endpoint: 'https://push.example/device', keys: { p256dh: 'p', auth: 'a' } };

const stub = (current: unknown) => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: async () => ({ pushManager: { getSubscription: async () => current } }),
    },
  });
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('resubscribeThisDevice', () => {
  it('この端末の購読があれば、サーバーに登録し直す', async () => {
    const fetchMock = stub({ toJSON: () => subscription });

    await resubscribeThisDevice();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual(subscription);
  });

  it('購読していない端末では何も送らない', async () => {
    const fetchMock = stub(null);

    await resubscribeThisDevice();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
