import { describe, expect, it } from 'vitest';

import {
  registrationTabIds,
  settingsAccess,
  settingsEntries,
  settingsPageOfPath,
  showsBlueskyConnection,
  showsBlueskyVisibilityNote,
  showsDigest,
} from './catalog.ts';

describe('settingsPageOfPath', () => {
  it.each([
    ['/settings', undefined],
    ['/settings/account', 'account'],
    ['/settings/my-plugins/', 'my-plugins'],
    ['/settings/unknown', undefined],
  ])('%s は %s を表示する', (pathname, expected) => {
    expect(settingsPageOfPath(pathname)).toBe(expected);
  });
});

describe('settingsEntries', () => {
  it('入口の一覧に、現在の状態を短く出す', () => {
    const entries = settingsEntries('self', {
      displayName: 'いおり',
      bluesky: { kind: 'linked', handle: 'iori.bsky.social' },
      visibility: 'unlisted',
    });

    expect(entries.map((entry) => [entry.id, entry.state])).toEqual([
      ['profile', 'いおり'],
      ['account', '@iori.bsky.social'],
      ['posting', '未収載'],
    ]);
  });

  it('Bluesky が使えなくても、パスキーとログアウトがあるアカウントは出す', () => {
    const entries = settingsEntries('self', { bluesky: { kind: 'unavailable' } });

    expect(entries.find((entry) => entry.id === 'account')).toEqual(
      expect.objectContaining({ state: undefined }),
    );
  });

  it('導入していないプラグインは出さない', () => {
    const ids = (group: 'self' | 'server', count: number) =>
      settingsEntries(group, { actorPluginCount: count, installedPluginCount: count }).map((entry) => entry.id);

    expect(ids('self', 0)).not.toContain('my-plugins');
    expect(ids('server', 0)).not.toContain('plugins');
    expect(ids('self', 1)).toContain('my-plugins');
    expect(ids('server', 1)).toContain('plugins');
  });

  it('連合は件数があるときだけ状態を出す', () => {
    const stateOf = (relayCount: number, blockedDomainCount: number) =>
      settingsEntries('server', { relayCount, blockedDomainCount }).find((e) => e.id === 'federation')?.state;

    expect(stateOf(0, 0)).toBeUndefined();
    expect(stateOf(1, 2)).toBe('リレー 1件、拒否 2件');
  });
});

describe('settingsAccess', () => {
  it('管理者と分かるまではサーバーの画面を描かず、管理者でなければ断る', () => {
    expect(settingsAccess('site', { isAdmin: false, isResolved: false })).toBe('checking');
    expect(settingsAccess('site', { isAdmin: false, isResolved: true })).toBe('adminOnly');
    expect(settingsAccess('site', { isAdmin: true, isResolved: true })).toBe('allowed');
    expect(settingsAccess('profile', { isAdmin: false, isResolved: false })).toBe('allowed');
  });
});

describe('使える機能に応じた出し分け', () => {
  it('AI が使えると分かったサーバーだけ、ダイジェストを出す', () => {
    expect([showsDigest(true), showsDigest(false), showsDigest(undefined)]).toEqual([true, false, false]);
  });

  it('連携できないサーバーで未連携なら、Bluesky の欄を出さない', () => {
    expect(showsBlueskyConnection({ kind: 'unavailable' })).toBe(false);
    expect(showsBlueskyConnection({ kind: 'unlinked' })).toBe(true);
    expect(showsBlueskyConnection({ kind: 'linked', handle: 'a.example' })).toBe(true);
  });

  it('Bluesky を連携している利用者にだけ、送信の制限を出す', () => {
    expect(showsBlueskyVisibilityNote({ kind: 'linked', handle: 'a.example' })).toBe(true);
    expect(showsBlueskyVisibilityNote({ kind: 'unlinked' })).toBe(false);
    expect(showsBlueskyVisibilityNote({ kind: 'unavailable' })).toBe(false);
  });
});

describe('registrationTabIds', () => {
  it('招待のタブは招待制のときだけ出す', () => {
    expect(registrationTabIds('invite')).toContain('invites');
    expect(registrationTabIds('open')).not.toContain('invites');
  });
});
