import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createBuildCheck, fetchClientBuild } from './clientBuild.ts';

const MINUTE = 60_000;

describe('新しい版の確認', () => {
  let now: number;
  const onNewBuild = vi.fn();
  const respond = vi.fn<() => Promise<Response>>();

  beforeEach(() => {
    now = 0;
    onNewBuild.mockClear();
    respond.mockReset().mockImplementation(async () => Response.json({ version: 'v2' }));
    vi.stubGlobal('fetch', respond);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('10分たつまでは確認せず、たった後に版が違えば知らせる', async () => {
    const check = createBuildCheck({ loadedVersion: 'v1', onNewBuild, now: () => now });
    now = 9 * MINUTE;
    await check();
    expect(respond).not.toHaveBeenCalled();

    now = 10 * MINUTE;
    await check();
    await check();

    expect(respond).toHaveBeenCalledTimes(1);
    expect(onNewBuild).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['版が同じ', async () => Response.json({ version: 'v1' })],
    ['応答が 404', async () => new Response('', { status: 404 })],
    ['通信断', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s なら知らせない', async (_, response) => {
    respond.mockImplementation(response);
    const check = createBuildCheck({ loadedVersion: 'v1', onNewBuild, now: () => now });
    now = 10 * MINUTE;

    await check();

    expect(onNewBuild).not.toHaveBeenCalled();
  });

  it('通信断と 404 を見分ける', async () => {
    respond.mockResolvedValueOnce(new Response('', { status: 404 })).mockRejectedValueOnce(new TypeError('x'));

    expect([await fetchClientBuild(), await fetchClientBuild()]).toEqual([
      { kind: 'reached', version: undefined },
      { kind: 'unreachable' },
    ]);
  });
});
