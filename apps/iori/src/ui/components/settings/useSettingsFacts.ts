import { useCallback, useEffect } from 'hono/jsx';

import { fetchBlueskyCredential } from '../../api/blueskyCredentialClient.ts';
import { fetchInstanceSettingsOrThrow } from '../../api/instanceSettings.ts';
import {
  fetchActorPlugins,
  fetchBlockedInboxDomains,
  fetchInstancePlugins,
  fetchPreferences,
  fetchRegistrationMode,
  fetchVerifyCredentials,
} from '../../api/mastodonClient.ts';
import { fetchRelaysOrThrow } from '../../api/relays.ts';
import { savedKind } from '../../router/screenStore.ts';
import { useScreenState } from '../../router/useScreenState.ts';
import type { SettingsFacts } from './catalog.ts';
import { SETTINGS_CHANGED_EVENT } from './settingsChanged.ts';

const factsKind = savedKind<SettingsFacts>({ scope: 'path' });

/** 一覧の状態を集める。取得に失敗したものは、状態を出さないだけにする */
export const useSettingsFacts = (isAdmin: boolean): SettingsFacts => {
  const [facts, setFacts] = useScreenState<SettingsFacts>('settings:facts', () => ({}), factsKind);

  const load = useCallback(() => {
    const collect = <T>(request: Promise<T>, toFacts: (value: T) => SettingsFacts) => {
      request.then((value) => setFacts((current) => ({ ...current, ...toFacts(value) })), () => undefined);
    };
    collect(fetchVerifyCredentials(), (me) => ({
      displayName: me.display_name.trim() === '' ? me.username : me.display_name,
    }));
    collect(fetchBlueskyCredential(), (credential) => ({
      bluesky: credential.source === 'settings'
        ? { kind: 'linked', handle: credential.handle ?? credential.did ?? '' }
        : credential.registrable
        ? { kind: 'unlinked' }
        : { kind: 'unavailable' },
    }));
    collect(fetchPreferences(), (preferences) => ({ visibility: preferences.defaultPostVisibility }));
    collect(fetchActorPlugins(), (plugins) => ({ actorPluginCount: plugins.length }));
    fetchInstanceSettingsOrThrow().then(
      ({ siteName, aiAvailable }) =>
        setFacts((current) => ({ ...current, siteName, aiAvailable: aiAvailable === true })),
      // 分からないときは、AI が要る項目を出さない
      () => setFacts((current) => ({ ...current, aiAvailable: current.aiAvailable ?? false })),
    );
    if (!isAdmin) return;
    collect(fetchRegistrationMode(), (registrationMode) => ({ registrationMode }));
    collect(fetchRelaysOrThrow(), (relays) => ({
      relayCount: relays.filter((relay) => relay.status === 'accepted').length,
    }));
    collect(fetchBlockedInboxDomains(), (domains) => ({ blockedDomainCount: domains.length }));
    collect(fetchInstancePlugins(), (loaded) => ({
      installedPluginCount: loaded.plugins.length + loaded.rejected.length,
    }));
  }, [isAdmin]);

  useEffect(() => {
    load();
    window.addEventListener(SETTINGS_CHANGED_EVENT, load);
    return () => window.removeEventListener(SETTINGS_CHANGED_EVENT, load);
  }, [load]);

  return facts;
};
