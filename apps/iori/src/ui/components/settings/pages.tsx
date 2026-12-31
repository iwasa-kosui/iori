import { useEffect, useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { useBlueskyStatus } from '../../hooks/useBlueskyStatus.ts';
import { BlueskyCredentialSection } from '../BlueskyCredentialSection.tsx';
import { BlueskyStatusNotice } from '../BlueskyStatusNotice.tsx';
import { PushSubscriptionSection } from '../PushSubscriptionSection.tsx';
import { secondaryButtonClass } from '../styles.ts';
import { TabList, TabPanel, tabPanelProps, useTabParam } from '../Tabs.tsx';
import { BlockedInboxDomainsSettingsSection } from './BlockedInboxDomainsSettingsSection.tsx';
import { BlueskyProfileSettingsEditor } from './BlueskyProfileSettingsSection.tsx';
import {
  federationTabIds,
  profileTabIds,
  type SettingsFacts,
  showsBlueskyConnection,
  showsBlueskyVisibilityNote,
  showsDigest,
} from './catalog.ts';
import { DigestSettingsSection } from './DigestSettingsSection.tsx';
import { PasskeySettingsSection } from './PasskeySettingsSection.tsx';
import { PostingSettingsSection } from './PostingSettingsSection.tsx';
import { ProfileSettingsSection } from './ProfileSettingsSection.tsx';
import { RelaysSettingsSection } from './RelaysSettingsSection.tsx';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { SETTINGS_CHANGED_EVENT } from './settingsChanged.ts';
import { SettingsSection } from './SettingsSection.tsx';

export const ProfileSettingsPage = () => {
  const { status } = useBlueskyStatus();
  const [selected, select] = useTabParam(profileTabIds);
  const [revision, setRevision] = useState(0);
  // status.enabled は、ログイン中のユーザーが Bluesky のアカウントをつないでいるときだけ true になる
  const hasTabs = status?.enabled === true;

  return (
    <>
      {hasTabs && (
        <TabList
          idPrefix='profile'
          label='プロフィール'
          tabs={[{ id: 'iori', label: 'Fediverse' }, { id: 'bluesky', label: 'Bluesky' }]}
          selected={selected}
          onSelect={select}
          hasPanels
          class='mb-3'
        />
      )}
      {/* 後からタブが現れても入力中の内容を保つため、要素は同じものを使う */}
      <div key='iori' {...(hasTabs ? tabPanelProps('profile', 'iori', selected) : {})}>
        <ProfileSettingsSection
          blueskyConnected={hasTabs}
          onBlueskySynced={() => setRevision((current) => current + 1)}
        />
      </div>
      {hasTabs && (
        <TabPanel key='bluesky' idPrefix='profile' id='bluesky' selected={selected}>
          <BlueskyProfileSettingsEditor revision={revision} />
        </TabPanel>
      )}
    </>
  );
};

const BlueskyConnectionSection = () => {
  const { status, reload } = useBlueskyStatus();

  useEffect(() => {
    window.addEventListener(SETTINGS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(SETTINGS_CHANGED_EVENT, reload);
  }, [reload]);

  return (
    <SettingsSection id='bluesky' title='Bluesky'>
      <BlueskyCredentialSection />
      <div class={rowPaddingClass}>
        <BlueskyStatusNotice status={status} page='home' clientLoadFailed={false} />
        <BlueskyStatusNotice status={status} page='notifications' clientLoadFailed={false} />
      </div>
    </SettingsSection>
  );
};

export const AccountSettingsPage = ({ facts }: Readonly<{ facts: SettingsFacts }>) => {
  const t = readTranslator(document);
  return (
    <>
      {showsBlueskyConnection(facts.bluesky) && <BlueskyConnectionSection key='bluesky' />}
      <PasskeySettingsSection key='passkeys' />
      <SettingsSection key='sign-out' id='sign-out'>
        <SettingRow label='この端末'>
          <form method='post' action='/auth/sign-out'>
            <button type='submit' class={secondaryButtonClass}>{t('securitySettings.signOut')}</button>
          </form>
        </SettingRow>
      </SettingsSection>
    </>
  );
};

export const PostingSettingsPage = ({ facts }: Readonly<{ facts: SettingsFacts }>) => (
  <>
    <SettingsSection key='posting' id='posting' title='投稿'>
      <PostingSettingsSection showsBlueskyNote={showsBlueskyVisibilityNote(facts.bluesky)} />
    </SettingsSection>
    <SettingsSection key='notifications' id='notifications' title='通知'>
      <PushSubscriptionSection />
    </SettingsSection>
    {showsDigest(facts.aiAvailable) && (
      <SettingsSection key='digest' id='digest' title='ダイジェスト'>
        <DigestSettingsSection />
      </SettingsSection>
    )}
  </>
);

export const FederationSettingsPage = () => {
  const [selected, select] = useTabParam(federationTabIds);
  return (
    <SettingsSection id='federation'>
      <TabList
        idPrefix='federation'
        label='連合'
        tabs={[{ id: 'relays', label: 'リレー' }, { id: 'blocked', label: '受信の拒否' }]}
        selected={selected}
        onSelect={select}
        inCard
        hasPanels
        class='mx-3 my-1.5'
      />
      <TabPanel idPrefix='federation' id='relays' selected={selected}>
        <RelaysSettingsSection />
      </TabPanel>
      <TabPanel idPrefix='federation' id='blocked' selected={selected}>
        <BlockedInboxDomainsSettingsSection />
      </TabPanel>
    </SettingsSection>
  );
};
