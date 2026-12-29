import { useCallback, useEffect, useState } from 'hono/jsx';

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
import { fetchPasskeyCredentials } from '../../api/passkeyClient.ts';
import { fetchRelaysOrThrow } from '../../api/relays.ts';
import type { SettingsFacts } from './catalog.ts';
import { SETTINGS_CHANGED_EVENT } from './settingsChanged.ts';

/** 一覧の状態を集める。取得に失敗したものは、状態を出さないだけにする */
export const useSettingsFacts = (isAdmin: boolean): SettingsFacts => {
  const [facts, setFacts] = useState<SettingsFacts>({});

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
    collect(fetchPasskeyCredentials(), (credentials) => ({ passkeyCount: credentials.length }));
    collect(fetchActorPlugins(), (plugins) => ({ actorPluginCount: plugins.length }));
    if (!isAdmin) return;
    collect(fetchInstanceSettingsOrThrow(), (settings) => ({ siteName: settings.siteName }));
    collect(fetchRegistrationMode(), (registrationMode) => ({ registrationMode }));
    collect(fetchRelaysOrThrow(), (relays) => ({ relayCount: relays.length }));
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
