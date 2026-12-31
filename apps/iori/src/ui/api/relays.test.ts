import { afterEach, describe, expect, it, vi } from 'vitest';

import { addRelay, fetchRelays, relayHost, unsubscribeRelay } from './relays.ts';

const stubFetch = (response: Response | Error) =>
  vi.stubGlobal('fetch', vi.fn(() => response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));

afterEach(() => vi.unstubAllGlobals());

describe('fetchRelays', () => {
  it('returns no relays when the response is not ok', async () => {
    stubFetch(new Response('{}', { status: 500 }));

    expect(await fetchRelays()).toEqual([]);
  });
});

describe('addRelay', () => {
  it('does not show the error body from the server', async () => {
    stubFetch(Response.json({ error: 'Already subscribed' }, { status: 409 }));

    expect(await addRelay('https://relay.example/actor')).toEqual({
      ok: false,
      message: 'リレーを追加できませんでした',
    });
  });

  it('同じ宛先のリレーが登録済みのときは、その旨を返す', async () => {
    stubFetch(Response.json({ error: 'Failed', type: 'RelayAlreadyExistsError' }, { status: 400 }));

    expect(await addRelay('https://relay.example/actor')).toEqual({
      ok: false,
      message: '同じ宛先のリレーがすでに登録されています',
    });
  });

  it.each([
    ['failed', '購読の申請をリレーに送信できませんでした。再送してください'],
    ['skipped', 'ほかの操作でリレーの状態が変わりました。もう一度お試しください'],
  ])('Follow を送れなかった %s の応答は、成功にしない', async (follow, message) => {
    stubFetch(Response.json({ success: true, relay: {}, follow }));

    expect(await addRelay('https://relay.example/actor')).toEqual({ ok: false, message });
  });
});

describe('unsubscribeRelay', () => {
  it('解除できてもリレーへの通知に失敗したときは、再送を促す', async () => {
    stubFetch(Response.json({ success: true, undoFollow: 'failed' }));

    expect(await unsubscribeRelay('r1')).toEqual({
      ok: false,
      message: '解除しましたが、リレーへの通知に失敗しました。再送してください',
    });
  });

  it('通信に失敗したときは、例外にせず理由を返す', async () => {
    stubFetch(new Error('offline'));

    expect(await unsubscribeRelay('r1')).toEqual({
      ok: false,
      message: '通信に失敗しました。もう一度お試しください',
    });
  });
});

describe('relayHost', () => {
  it('returns the host of the actor URI', () => {
    expect(relayHost({ relayId: 'r1', actorUri: 'https://relay.example/actor', status: 'accepted' })).toBe(
      'relay.example',
    );
  });

  it('returns the raw value when the actor URI is not a URL', () => {
    expect(relayHost({ relayId: 'r1', actorUri: 'not a url', status: 'pending' })).toBe('not a url');
  });
});
