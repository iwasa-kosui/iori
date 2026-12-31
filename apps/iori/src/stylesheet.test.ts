import { describe, expect, it, vi } from 'vitest';

import { resolveStylesheetHref, STYLESHEET_MANIFEST_PATH, stylesheetLinkTag } from './stylesheet.ts';

const origin = 'https://worker.test';

const assetsOf = (files: Readonly<Record<string, string>>) => ({
  fetch: vi.fn(async (url: string) => {
    const body = files[new URL(url).pathname];
    return body === undefined ? new Response(null, { status: 404 }) : new Response(body);
  }),
});

describe('resolveStylesheetHref', () => {
  it('ビルドが書き出した名前を返し、2回目は読み直さない', async () => {
    const assets = assetsOf({ [STYLESHEET_MANIFEST_PATH]: JSON.stringify({ href: '/static/chunks/app-new.css' }) });

    expect(await resolveStylesheetHref(assets, origin)).toBe('/static/chunks/app-new.css');
    expect(await resolveStylesheetHref(assets, origin)).toBe('/static/chunks/app-new.css');
    expect(assets.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ファイルが無い', {}],
    ['JSON ではない', { [STYLESHEET_MANIFEST_PATH]: '<html>' }],
    ['CSS のパスではない', { [STYLESHEET_MANIFEST_PATH]: JSON.stringify({ href: 'https://evil.test/a.css' }) }],
  ])('名前を読めないとき(%s)は固定の名前を返し、次の要求で読み直す', async (_, files) => {
    const assets = assetsOf(files);

    expect(await resolveStylesheetHref(assets, origin)).toBe('/static/app.css');
    await resolveStylesheetHref(assets, origin);
    expect(assets.fetch).toHaveBeenCalledTimes(2);
  });
});

describe('stylesheetLinkTag', () => {
  it('読み込みに失敗したら、固定の名前の CSS に一度だけ切り替える', () => {
    expect(stylesheetLinkTag('/static/chunks/app-old.css')).toBe(
      '<link rel="stylesheet" href="/static/chunks/app-old.css" onerror="this.onerror=null;this.href=\'/static/app.css\'">',
    );
  });
});
