import { describe, expect, it } from 'vitest';

import type { InstanceSettings } from './domain/instanceSettings/instanceSettings.ts';
import { UserId } from './domain/user/userId.ts';
import { createWorkerPageFallback, type WorkerPageIdentity } from './workerPageFallback.ts';

const settingsOf = (overrides: Partial<InstanceSettings> = {}): InstanceSettings => ({
  siteName: 'My Site',
  siteDescription: 'A site for tests',
  aboutText: '',
  timeZone: 'UTC',
  locale: 'ja',
  botPersona: '',
  ...overrides,
});

const fallback = (request: Request, identity?: WorkerPageIdentity, overrides: Partial<InstanceSettings> = {}) =>
  createWorkerPageFallback(
    request,
    identity,
    async () => settingsOf(overrides),
    async () => '/static/chunks/app-0123456789.css',
  );

const inPage = (request: Request, identity?: WorkerPageIdentity) =>
  createWorkerPageFallback(
    request,
    identity,
    async () => settingsOf(),
    async () => '/static/chunks/app-0123456789.css',
    { isEnabled: true, loadBuild: async () => 'v1' },
  );

const loggedIn = () => ({ isLoggedIn: true, userId: UserId.generate() });

describe('createWorkerPageFallback', () => {
  it.each([
    '/federated',
    '/bookmarks',
    '/settings',
    '/messages/3kconvo/',
    '/messages/fediverse/WyJhIl0',
    '/bluesky/profile/alice.bsky.social/',
    '/bluesky/profile/did:plc:abc/post/3kxyz',
  ])('redirects the private page %s to /sign-in when logged out, without caching', async (path) => {
    const response = await fallback(new Request(`https://worker.test${path}`));

    expect(response?.status).toBe(302);
    expect(response?.headers.get('Location')).toBe('/sign-in');
    expect(response?.headers.get('Cache-Control')).toBe('no-store');
    expect(await response?.text()).toBe('');
  });

  it('redirects a private page for an expired session cookie', async () => {
    const response = await fallback(
      new Request('https://worker.test/bookmarks', { headers: { Cookie: 'sessionId=expired' } }),
      { isLoggedIn: false },
    );

    expect(response?.status).toBe(302);
    expect(response?.headers.get('Location')).toBe('/sign-in');
  });

  it.each(['/bookmarks', '/settings', '/bluesky/profile/did:plc:abc/post/3kxyz'])(
    'renders the private page %s for a logged-in user with no-store and noindex',
    async (path) => {
      const response = await fallback(new Request(`https://worker.test${path}`), loggedIn());

      expect(response?.status).toBe(200);
      expect(response?.headers.get('Cache-Control')).toBe('no-store');
      expect(response?.headers.get('X-Robots-Tag')).toBe('noindex');
      expect(await response?.text()).toContain('<meta name="robots" content="noindex">');
    },
  );

  it.each([
    '/posts',
    '/posts/a/b',
    '/not-a-page',
    '/bluesky/profile/',
    '/bluesky/profile/a/b',
    '/bluesky/profile/alice.bsky.social/post/3kxyz',
    '/bluesky/profile/did:plc:abc/post/3kxyz/extra',
    '/messages/a/b',
    '/messagesx',
    '/messages/fediverse/',
    '/feeds/a',
  ])('does not claim %s', async (path) => {
    expect(await fallback(new Request(`https://worker.test${path}`), loggedIn())).toBeUndefined();
  });

  it('ビルドした CSS を head の先頭近くで読み込み、外部の CDN を参照しない', async () => {
    const html = await (await fallback(new Request('https://worker.test/about')))!.text();

    expect(html).toContain('<link rel="stylesheet" href="/static/chunks/app-0123456789.css"');
    expect(html.indexOf('<link rel="stylesheet"')).toBeLessThan(html.indexOf('<title>'));
    expect(html).not.toMatch(/<(script|link)[^>]+(src|href)="https?:/);
  });

  it('does not add noindex to public pages', async () => {
    const response = await fallback(new Request('https://worker.test/about'));

    expect(response?.headers.get('X-Robots-Tag')).toBeNull();
    expect(await response?.text()).not.toContain('name="robots"');
  });

  it('/sign-up にだけ、招待コードを外部サイトへ送らず、登録フォームの送信は妨げない Referrer-Policy を付ける', async () => {
    const signUp = await fallback(new Request('https://worker.test/sign-up?invite=token'));
    const signIn = await fallback(new Request('https://worker.test/sign-in'));

    expect(signUp?.headers.get('Referrer-Policy')).toBe('same-origin');
    expect(signIn?.headers.get('Referrer-Policy')).toBeNull();
  });

  it('embeds prefetch-only speculation rules that never target /auth or prerender', async () => {
    const response = await fallback(new Request('https://worker.test/about'));
    const html = (await response?.text()) ?? '';
    const match = /<script type="speculationrules">([^<]*)<\/script>/.exec(html);

    expect(match).not.toBeNull();
    const rules = JSON.parse(match?.[1] ?? '{}') as { prefetch?: { eagerness?: string }[]; prerender?: unknown };
    expect(rules.prerender).toBeUndefined();
    expect(match?.[1]).not.toContain('prerender');
    expect(match?.[1]).not.toContain('/auth');
  });

  it('title、description、html の lang、ホーム画面のアプリ名、殻のサイト名とタイムゾーンに、設定を使う', async () => {
    const html = await (await fallback(new Request('https://worker.test/about')))?.text() ?? '';

    expect(html).toContain('<html lang="ja">');
    expect(html).toContain('<title>このサイトについて | My Site</title>');
    expect(html).toContain('<meta name="description" content="A site for tests">');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="My Site">');
    expect(html).toContain('data-site-name="My Site"');
    expect(html).toContain('data-time-zone="UTC"');
  });

  it('殻の #root に、設定の言語を data-locale として埋める', async () => {
    const html = await (await fallback(new Request('https://worker.test/about')))?.text() ?? '';

    expect(html).toContain('data-locale="ja"');
  });

  it('日本語のページ名を辞書から引いて title にする', async () => {
    const html = await (await fallback(new Request('https://worker.test/search'), loggedIn()))?.text() ?? '';

    expect(html).toContain('<title>検索 | My Site</title>');
  });

  it('ホームの title はサイト名だけにする', async () => {
    const html = await (await fallback(new Request('https://worker.test/')))?.text() ?? '';

    expect(html).toContain('<title>My Site</title>');
  });

  it('説明が空なら description にサイト名を使う', async () => {
    const html = await (await fallback(new Request('https://worker.test/about'), undefined, { siteDescription: '' }))
      ?.text() ?? '';

    expect(html).toContain('<meta name="description" content="My Site">');
  });

  it('サイト名の HTML を無効にして埋め込む', async () => {
    const html = await (await fallback(new Request('https://worker.test/about'), undefined, {
      siteName: '<script>alert("x")</script>',
    }))?.text() ?? '';

    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  });

  it.each(['/', '/settings/profile', '/likes'])(
    '画面内の移動が有効なら、%s に印と版を渡し、HTML を先読みしない',
    async (path) => {
      const html = await (await inPage(new Request(`https://worker.test${path}`), loggedIn()))!.text();

      expect(html).toContain('data-client-nav="enabled" data-build="v1"');
      expect(html).not.toContain('speculationrules');
    },
  );

  it('画面内の移動が有効でも、対象外の画面の HTML は変えない', async () => {
    const identity = loggedIn();
    const request = () => new Request('https://worker.test/users/alice');

    expect(await (await inPage(request(), identity))!.text()).toBe(await (await fallback(request(), identity))!.text());
  });

  type PageParts = Readonly<{
    title: string;
    entry: string;
    isPrivate: boolean;
    shell: string;
    bodyClass: string | undefined;
  }>;

  const page = (entry: string, title: string, overrides: Partial<PageParts> = {}): PageParts => ({
    entry,
    title: `${title} | My Site`,
    isPrivate: false,
    shell: 'shell',
    bodyClass: undefined,
    ...overrides,
  });
  const privatePage = (entry: string, title: string): PageParts => page(entry, title, { isPrivate: true });
  const settingsPage = page('settings', '設定', { isPrivate: true, shell: 'shell shell-wide', bodyClass: 'no-fab' });

  const pages: readonly (readonly [string, PageParts])[] = [
    ['/', page('home', '', { title: 'My Site' })],
    ['/about', page('about', 'このサイトについて')],
    ['/articles', page('articles', '記事')],
    ['/articles/a1', page('articleDetail', '記事')],
    ['/users/alice/articles/a1/', page('articleDetail', '記事')],
    ['/bookmarks', privatePage('bookmarks', 'ブックマーク')],
    ['/federated', privatePage('federatedTimeline', '連合タイムライン')],
    ['/feeds', privatePage('blueskyFeeds', 'フィード')],
    ['/follow', page('follow', 'フォロー')],
    ['/likes', page('likedPosts', 'いいねした投稿')],
    ['/messages', privatePage('messages', 'メッセージ')],
    ['/messages/3kconvo', privatePage('messages', 'メッセージ')],
    ['/messages/fediverse/WyJhIl0', privatePage('messages', 'メッセージ')],
    ['/notifications', page('notifications', '通知')],
    ['/search', page('search', '検索')],
    ['/settings', settingsPage],
    ['/settings/profile', settingsPage],
    ['/settings/account', settingsPage],
    ['/settings/posting', settingsPage],
    ['/settings/my-plugins', settingsPage],
    ['/settings/site', settingsPage],
    ['/settings/users', settingsPage],
    ['/settings/federation', settingsPage],
    ['/settings/plugins/', settingsPage],
    ['/sign-in', page('signIn', 'ログイン')],
    ['/sign-up', page('signUp', 'アカウント登録')],
    ['/remote-users/r1', page('remoteUser', 'プロフィール')],
    ['/users/alice', page('localUser', 'プロフィール')],
    ['/posts/p1', page('localPost', '投稿')],
    ['/users/alice/posts/p1/', page('localPost', '投稿')],
    ['/bluesky/profile/alice.bsky.social', privatePage('blueskyProfile', 'Bluesky のプロフィール')],
    ['/bluesky/profile/did:plc:abc', privatePage('blueskyProfile', 'Bluesky のプロフィール')],
    ['/bluesky/profile/did:plc:abc/post/3kxyz', privatePage('blueskyPost', 'Bluesky')],
  ];

  const PART_PATTERNS = {
    title: /<title>(.*)<\/title>/,
    robots: /\n *<meta name="robots" content="(noindex)">/,
    entry: /<script type="module" src="\/static\/(\w+)\.js">/,
    body: /<body(?: class="([^"]*)")?>/,
    shell: /<div class="(shell[^"]*)">/,
  } as const;

  const partsOf = (html: string): PageParts => {
    const valueOf = (name: keyof typeof PART_PATTERNS) => PART_PATTERNS[name].exec(html)?.[1];
    return {
      title: valueOf('title') ?? '',
      entry: valueOf('entry') ?? '',
      isPrivate: valueOf('robots') !== undefined,
      shell: valueOf('shell') ?? '',
      bodyClass: valueOf('body'),
    };
  };

  /** 画面ごとに変わる所を除いた HTML。ナビの現在地は navCurrent.test.ts で確かめる */
  const commonPartOf = (html: string): string =>
    Object.values(PART_PATTERNS)
      .reduce((rest, pattern) => rest.replace(pattern, ''), html)
      .replace(/<nav [\s\S]*?<\/nav>/g, '');

  it('ログイン中の HTML は、画面ごとの title、entry、noindex、枠の class だけが違う', async () => {
    const identity = loggedIn();
    const htmls = await Promise.all(
      pages.map(async ([path]) => await (await fallback(new Request(`https://worker.test${path}`), identity))!.text()),
    );

    expect(pages.map(([path], index) => [path, partsOf(htmls[index]!)])).toEqual(pages);
    expect(new Set(htmls.map(commonPartOf)).size).toBe(1);
  });

  it('未ログインの HTML も同じで、ログインが要る画面だけ /sign-in へ移す', async () => {
    const responses = await Promise.all(
      pages.map(async ([path]) => (await fallback(new Request(`https://worker.test${path}`), { isLoggedIn: false }))!),
    );

    expect(pages.filter((_, index) => responses[index]!.headers.get('Location') === '/sign-in').map(([path]) => path))
      .toEqual(pages.filter(([, { isPrivate }]) => isPrivate).map(([path]) => path));
    const publicPages = pages.flatMap(([path, parts], index) => parts.isPrivate ? [] : [{ path, parts, index }]);
    const htmls = await Promise.all(publicPages.map(({ index }) => responses[index]!.text()));
    expect(htmls.map(partsOf)).toEqual(publicPages.map(({ parts }) => ({ ...parts, shell: 'shell shell-solo' })));
    expect(new Set(htmls.map(commonPartOf)).size).toBe(1);
  });
});
