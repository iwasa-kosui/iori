import { describe, expect, it, vi } from 'vitest';

import { isClientNavEnabled, resolveClientBuild } from './clientBuild.ts';

describe('clientBuild', () => {
  it.each([[undefined, true], ['', true], ['enabled', true], ['disabled', false]])(
    'IORI_CLIENT_NAV が %s のとき、画面内の移動の有効は %s',
    (value, expected) => {
      expect(isClientNavEnabled(value)).toBe(expected);
    },
  );

  it('版を1回だけ読み、読めなかったときは次に読み直す', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({}) })
      .mockResolvedValue({ ok: true, json: async () => ({ version: 'v1' }) });
    const assets = { fetch };

    const versions = [
      await resolveClientBuild(assets, 'https://iori.test'),
      await resolveClientBuild(assets, 'https://iori.test'),
      await resolveClientBuild(assets, 'https://iori.test'),
    ];

    expect(versions).toEqual([undefined, 'v1', 'v1']);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
