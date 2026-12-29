import { useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { BlockedInboxDomainsSettingsSection } from './BlockedInboxDomainsSettingsSection.tsx';
import { BlueskyProfileSettingsSection } from './BlueskyProfileSettingsSection.tsx';
import { BlueskySettingsSection } from './BlueskySettingsSection.tsx';
import { DigestSettingsSection } from './DigestSettingsSection.tsx';
import { InstanceSettingsSection } from './InstanceSettingsSection.tsx';
import { NotificationsSettingsSection } from './NotificationsSettingsSection.tsx';
import { PluginInstallationsSettingsSection } from './PluginInstallationsSettingsSection.tsx';
import { PluginsSettingsSection } from './PluginsSettingsSection.tsx';
import { PostingSettingsSection } from './PostingSettingsSection.tsx';
import { ProfileSettingsSection } from './ProfileSettingsSection.tsx';
import { RegistrationSettingsSection } from './RegistrationSettingsSection.tsx';
import { RelaysSettingsSection } from './RelaysSettingsSection.tsx';
import { SecuritySettingsSection } from './SecuritySettingsSection.tsx';
import { SETTINGS_CONTENT_ID, SettingsNav } from './SettingsNav.tsx';

type Props = Readonly<{
  isAdmin: boolean;
  onProfileLoaded?: () => void;
}>;

export const SettingsView = ({ isAdmin, onProfileLoaded }: Props) => {
  const t = readTranslator(document);
  const [blueskyProfileRevision, setBlueskyProfileRevision] = useState(0);
  return (
    <div>
      <h1 class='pb-3 text-xl font-bold tracking-[-0.01em] text-ink md:border-b md:border-line'>
        {t('settingsView.title')}
      </h1>
      <div class='md:grid md:grid-cols-[156px_minmax(0,1fr)] md:gap-8'>
        <SettingsNav />
        <div id={SETTINGS_CONTENT_ID} class='min-w-0'>
          <ProfileSettingsSection
            onLoaded={onProfileLoaded}
            onBlueskyProfileSaved={() => setBlueskyProfileRevision((revision) => revision + 1)}
          />
          <PostingSettingsSection />
          <NotificationsSettingsSection />
          <DigestSettingsSection />
          <BlueskySettingsSection />
          <BlueskyProfileSettingsSection revision={blueskyProfileRevision} />
          <PluginsSettingsSection />
          <SecuritySettingsSection />
          {isAdmin && (
            <>
              <h2
                data-settings-group='サーバー管理'
                class='border-b border-line pb-2 pt-10 text-xl font-bold tracking-[-0.01em] text-ink'
              >
                サーバー管理
              </h2>
              <InstanceSettingsSection />
              <RegistrationSettingsSection />
              <RelaysSettingsSection />
              <BlockedInboxDomainsSettingsSection />
              <PluginInstallationsSettingsSection />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
