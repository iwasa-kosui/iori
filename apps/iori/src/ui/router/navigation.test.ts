import { describe, expect, it } from 'vitest';

import { decideLink, decideMove, decidePop, type LinkPress, ScreenTarget, type Viewer } from './navigation.ts';

const BASE = 'https://iori.test';
const OWNER: Viewer = { isLoggedIn: true, canOpenMessages: true };
const press = (overrides: Partial<LinkPress> = {}): LinkPress => ({
  href: `${BASE}/likes`,
  linkTarget: '',
  isDownload: false,
  button: 0,
  hasModifier: false,
  isPrevented: false,
  currentHref: `${BASE}/`,
  viewer: OWNER,
  ...overrides,
});
const targetOf = (path: string) => ScreenTarget.of(path, `${BASE}/`, OWNER)!;

describe('リンクを押したときの判定', () => {
  it.each<readonly [string, Partial<LinkPress>]>([
    ['修飾キー', { hasModifier: true }],
    ['左以外のボタン', { button: 1 }],
    ['ほかの処理が既定の動きを止めた', { isPrevented: true }],
    ['新しいタブ', { linkTarget: '_blank' }],
    ['名前つきの枠', { linkTarget: 'other' }],
    ['保存', { isDownload: true }],
    ['別のサイト', { href: 'https://other.test/likes' }],
    ['対象外の画面', { href: `${BASE}/sign-in` }],
    ['ActivityPub の一覧', { href: `${BASE}/users/alice/followers` }],
    ['対象外の設定', { href: `${BASE}/settings/passkeys` }],
    ['画像', { href: `${BASE}/uploads/a.png` }],
    ['同じ画面の中の位置', { href: `${BASE}/#post-modal` }],
    ['未ログインで開けない画面', { href: `${BASE}/bookmarks`, viewer: { ...OWNER, isLoggedIn: false } }],
    ['所有者でない利用者のメッセージ', {
      href: `${BASE}/messages/fediverse/key`,
      viewer: { ...OWNER, canOpenMessages: false },
    }],
    ['URL ではない', { href: 'javascript:void(0)' }],
  ])('%s なら、ブラウザーに任せる', (_, overrides) => {
    expect(decideLink(press(overrides))).toEqual({ kind: 'browser' });
  });

  it.each([
    ['/likes', '/'],
    ['/#post-modal', '/notifications'],
    ['/articles?author=bob', '/articles'],
    ['/likes', '/likes?source=bluesky'],
    ['/settings/profile', '/settings'],
    ['/users/alice/posts/post-1', '/users/alice'],
    ['/bluesky/profile/did:plc:abc/post/3kxyz', '/'],
    ['/messages/fediverse/key', '/messages'],
  ])('%s へ %s から移る', (href, current) => {
    expect(decideMove(href, `${BASE}${current}`, OWNER)).toMatchObject({ kind: 'move', target: { url: href } });
  });

  it('表示中の画面のリンクは、先頭から開き直す', () => {
    expect(decideMove('/', `${BASE}/#post-modal`, OWNER)).toMatchObject({ kind: 'sameScreen', target: { url: '/' } });
  });
});

describe('戻る・進むの判定', () => {
  const shown = { target: targetOf('/likes'), entry: { key: 'c', index: 4 } };
  const pop = (path: string, key: string, index: number, needsConfirmation = false, needsSaves = false) =>
    decidePop({ shown, entry: { key, index }, target: targetOf(path), needsConfirmation, needsSaves });

  it('ほかの画面なら移る', () => {
    expect(pop('/notifications', 'a', 2)).toMatchObject({ kind: 'move', entry: { key: 'a' } });
  });

  it('同じ画面の中のタブなら、画面に任せる', () => {
    expect(pop('/likes?source=bluesky', 'b', 3, true)).toMatchObject({ kind: 'withinScreen' });
  });

  it('記事の著者が違えば、同じパスでも移る', () => {
    const articles = { target: targetOf('/articles'), entry: { key: 'c', index: 4 } };
    expect(
      decidePop({
        shown: articles,
        entry: { key: 'b', index: 3 },
        target: targetOf('/articles?author=bob'),
        needsConfirmation: false,
        needsSaves: false,
      }),
    ).toMatchObject({ kind: 'move' });
  });

  it.each([[2, 2], [6, -2]])('確認が要るときは、%i 番の履歴から元の履歴までの数を返す', (index, stepsBack) => {
    expect(pop('/notifications', 'a', index, true)).toMatchObject({ kind: 'ask', stepsBack });
  });

  it.each([[false, 'saveFirst'], [true, 'ask']])(
    '読み直す前に自動保存が終わっていなければ、元の履歴へ戻す（入力の確認が要るか: %s）',
    (needsConfirmation, kind) => {
      expect(pop('/notifications', 'a', 2, needsConfirmation, true)).toMatchObject({ kind, stepsBack: 2 });
    },
  );

  it('表示中の履歴に戻ったら、何もしない', () => {
    expect(pop('/likes', 'c', 4, true)).toEqual({ kind: 'settled' });
  });

  it('目印の無い履歴は、ブラウザーが足したものとして引き取る', () => {
    expect(
      decidePop({ shown, entry: undefined, target: targetOf('/likes#x'), needsConfirmation: true, needsSaves: false }),
    )
      .toEqual({ kind: 'adopt' });
  });

  it('対象外の URL は読み直す', () => {
    expect(
      decidePop({
        shown,
        entry: { key: 'a', index: 1 },
        target: undefined,
        needsConfirmation: false,
        needsSaves: false,
      }),
    )
      .toEqual({ kind: 'reload' });
  });
});
