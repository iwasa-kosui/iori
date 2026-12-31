import { describe, expect, it, vi } from 'vitest';

import { createDefaultPostVisibilityCache } from './useDefaultPostVisibility.ts';

describe('createDefaultPostVisibilityCache', () => {
  it('2回続けて読み込んでも、取得は1回だけ行う', async () => {
    const fetchDefault = vi.fn(() => Promise.resolve('private' as const));
    const cache = createDefaultPostVisibilityCache(fetchDefault);

    const [first, second] = await Promise.all([cache.load(), cache.load()]);

    expect(first).toBe('private');
    expect(second).toBe('private');
    expect(fetchDefault).toHaveBeenCalledTimes(1);
  });

  it('取得に失敗したら、次の読み込みで取得し直す', async () => {
    const fetchDefault = vi.fn<() => Promise<'public' | 'unlisted'>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce('unlisted');
    const cache = createDefaultPostVisibilityCache(fetchDefault);

    await expect(cache.load()).rejects.toThrow('network');
    await expect(cache.load()).resolves.toBe('unlisted');
    expect(fetchDefault).toHaveBeenCalledTimes(2);
  });

  it('値を置き換えたら、取得せずに新しい値を返す', async () => {
    const fetchDefault = vi.fn(() => Promise.resolve('public' as const));
    const cache = createDefaultPostVisibilityCache(fetchDefault);
    await cache.load();

    cache.replace('private');

    await expect(cache.load()).resolves.toBe('private');
    expect(fetchDefault).toHaveBeenCalledTimes(1);
  });

  it('捨てたら、次の読み込みで取得し直す', async () => {
    const fetchDefault = vi.fn(() => Promise.resolve('public' as const));
    const cache = createDefaultPostVisibilityCache(fetchDefault);
    await cache.load();

    cache.clear();
    expect(cache.peek()).toBeUndefined();
    await cache.load();

    expect(fetchDefault).toHaveBeenCalledTimes(2);
  });

  it('取得を終えるまでは値を持たず、終えたら同期で返す', async () => {
    const cache = createDefaultPostVisibilityCache(() => Promise.resolve('private'));

    const loading = cache.load();
    expect(cache.peek()).toBeUndefined();
    await loading;

    expect(cache.peek()).toBe('private');
  });

  it('取得に失敗したら、値を持たないままにする', async () => {
    const cache = createDefaultPostVisibilityCache(() => Promise.reject(new Error('network')));

    await expect(cache.load()).rejects.toThrow('network');

    expect(cache.peek()).toBeUndefined();
  });

  it('取得の途中で値を置き換えたら、後から届いた古い値で上書きしない', async () => {
    let respond: (visibility: 'public') => void = () => {};
    const cache = createDefaultPostVisibilityCache(() => new Promise((resolve) => (respond = resolve)));
    const loading = cache.load();

    cache.replace('private');
    expect(cache.peek()).toBe('private');
    respond('public');
    await loading;

    expect(cache.peek()).toBe('private');
    await expect(cache.load()).resolves.toBe('private');
  });
});
