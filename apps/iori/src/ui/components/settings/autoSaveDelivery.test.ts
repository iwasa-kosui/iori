import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { changeDigestTopicEnabled, saveDigestSubscription } from '../../api/digestSettings.ts';
import { type InstanceSettingsBody, saveInstanceSettings } from '../../api/instanceSettings.ts';
import { savePreferences, saveRegistrationMode } from '../../api/mastodonClient.ts';

const settings = { siteName: 'テスト', aboutText: '' } as InstanceSettingsBody;

describe('自動保存の送信', () => {
  const sent = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({}));
  const keepsAlive = () => sent.mock.lastCall![1]!.keepalive;

  beforeEach(() => {
    sent.mockClear();
    vi.stubGlobal('fetch', sent);
  });
  afterEach(() => void vi.unstubAllGlobals());

  it.each<readonly [string, () => Promise<unknown>]>([
    ['投稿の既定の公開範囲', () => savePreferences({ defaultPostVisibility: 'public' })],
    ['登録方式', () => saveRegistrationMode('invite')],
    ['ダイジェストの購読', () => saveDigestSubscription({} as never)],
    ['ダイジェストのトピック', () => changeDigestTopicEnabled('topic', true)],
    ['サイトの設定', () => saveInstanceSettings(settings)],
  ])('%s は、途中で文書を離れても送り終える', async (_, save) => {
    await save();
    expect(keepsAlive()).toBe(true);
  });

  it('大きいサイトの設定は、keepalive の上限で失敗しないように、ふつうに送る', async () => {
    await saveInstanceSettings({ ...settings, aboutText: 'あ'.repeat(10_000), botPersona: 'あ'.repeat(10_000) });
    expect(keepsAlive()).toBe(false);
  });
});
