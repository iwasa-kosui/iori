import { describe, expect, it } from 'vitest';

import { registrationTabIds, settingsEntries, settingsPageOfPath } from './catalog.ts';

describe('settingsPageOfPath', () => {
  it.each([
    ['/settings', undefined],
    ['/settings/profile', 'profile'],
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
      passkeyCount: 0,
    });

    expect(entries.map((entry) => [entry.id, entry.state])).toEqual([
      ['profile', 'いおり'],
      ['bluesky', '@iori.bsky.social'],
      ['posting', '未収載'],
      ['login', 'パスワードのみ'],
    ]);
  });

  it('使えない Bluesky と、導入していないプラグインは出さない', () => {
    const ids = settingsEntries('self', { bluesky: { kind: 'unavailable' }, actorPluginCount: 0 }).map((e) => e.id);

    expect(ids).toEqual(['profile', 'posting', 'login']);
    expect(settingsEntries('server', { installedPluginCount: 1 }).map((e) => e.id)).toContain('plugins');
  });

  it('連合は件数があるときだけ状態を出す', () => {
    const stateOf = (relayCount: number, blockedDomainCount: number) =>
      settingsEntries('server', { relayCount, blockedDomainCount }).find((e) => e.id === 'federation')?.state;

    expect(stateOf(0, 0)).toBeUndefined();
    expect(stateOf(1, 2)).toBe('リレー 1件、拒否 2件');
  });
});

describe('registrationTabIds', () => {
  it('招待のタブは招待制のときだけ出す', () => {
    expect(registrationTabIds('invite')).toContain('invites');
    expect(registrationTabIds('open')).not.toContain('invites');
  });
});
