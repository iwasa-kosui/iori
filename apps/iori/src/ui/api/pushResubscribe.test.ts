import { afterEach, describe, expect, it, vi } from 'vitest';

import { subscribeThisDevice, syncThisDevice } from './pushResubscribe.ts';

const ME = '11111111-1111-4111-8111-111111111111';
const SOMEONE_ELSE = '22222222-2222-4222-8222-222222222222';
const REGISTRATION = '/api/iori/v1/push/registration';
const SUBSCRIBE = '/api/iori/v1/push/subscribe';

type Device = Readonly<{
  subscribed?: boolean;
  registration?: 'registered' | 'absent';
  rememberedUser?: string;
  subscribeStatus?: number;
  subscribedElsewhere?: boolean;
}>;

const setup = (
  { subscribed = true, registration = 'absent', rememberedUser, subscribeStatus = 200, subscribedElsewhere = false }:
    Device,
) => {
  const requests: Array<Readonly<{ path: string; endpoint: unknown }>> = [];
  const storage = new Map<string, string>(
    rememberedUser === undefined ? [] : [['iori:push-subscriber', rememberedUser]],
  );
  let registered = registration;
  let issued = 1;
  const issue = () => {
    const endpoint = `https://push.example/${issued++}`;
    return {
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    };
  };
  let current: ReturnType<typeof issue> | null = subscribed ? issue() : null;
  const worker = {
    pushManager: { getSubscription: async () => current, subscribe: async () => (current ??= issue()) },
  };
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  });
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async () => worker, register: async () => worker },
  });
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/push/vapid-public-key') return Response.json({ publicKey: 'AAAA' });
    requests.push({ path, endpoint: (JSON.parse(init!.body as string) as { endpoint: unknown }).endpoint });
    if (path === REGISTRATION) return Response.json({ registration: registered, userId: ME });
    if (subscribeStatus === 200 || subscribedElsewhere) registered = 'registered';
    return Response.json({}, { status: subscribeStatus });
  });
  return { requests, remembered: () => storage.get('iori:push-subscriber') };
};

afterEach(() => vi.unstubAllGlobals());

describe('syncThisDevice', () => {
  it('自分が購読した端末で、サーバーに購読が無ければ登録し直す', async () => {
    const h = setup({ rememberedUser: ME });

    expect(await syncThisDevice()).toBe('subscribed');

    expect(h.requests).toEqual([
      { path: REGISTRATION, endpoint: 'https://push.example/1' },
      { path: SUBSCRIBE, endpoint: 'https://push.example/1' },
    ]);
  });

  it('サーバーに自分の購読があれば登録せず、自分が購読した端末として記録する', async () => {
    const h = setup({ registration: 'registered' });

    expect(await syncThisDevice()).toBe('subscribed');

    expect(h.requests.map(({ path }) => path)).toEqual([REGISTRATION]);
    expect(h.remembered()).toBe(ME);
  });

  it.each([['別の利用者', SOMEONE_ELSE], ['不明な利用者', undefined]])(
    '%sが購読した端末では、その購読を引き継がない',
    async (_name, rememberedUser) => {
      const h = setup({ ...(rememberedUser === undefined ? {} : { rememberedUser }) });

      expect(await syncThisDevice()).toBe('notSubscribed');

      expect(h.requests.map(({ path }) => path)).toEqual([REGISTRATION]);
      expect(h.remembered()).toBe(rememberedUser);
    },
  );

  it('購読していない端末では何も送らない', async () => {
    const h = setup({ subscribed: false, rememberedUser: ME });

    expect(await syncThisDevice()).toBe('notSubscribed');

    expect(h.requests).toEqual([]);
  });

  it('同時に開いた別の画面が先に登録していれば、購読済みにする', async () => {
    setup({ rememberedUser: ME, subscribeStatus: 400, subscribedElsewhere: true });

    expect(await syncThisDevice()).toBe('subscribed');
  });

  it('登録し直せなければ失敗にする', async () => {
    setup({ rememberedUser: ME, subscribeStatus: 500 });

    await expect(syncThisDevice()).rejects.toThrow();
  });
});

describe('subscribeThisDevice', () => {
  it('前の利用者の購読が残っていれば破棄し、新しい購読を登録して自分の端末として記録する', async () => {
    const h = setup({ rememberedUser: SOMEONE_ELSE });

    await subscribeThisDevice();

    expect(h.requests.filter(({ path }) => path === SUBSCRIBE)).toEqual([
      { path: SUBSCRIBE, endpoint: 'https://push.example/2' },
    ]);
    expect(h.remembered()).toBe(ME);
  });

  it('サーバーが拒否したら失敗にする', async () => {
    setup({ subscribed: false, subscribeStatus: 400 });

    await expect(subscribeThisDevice()).rejects.toThrow();
  });
});
