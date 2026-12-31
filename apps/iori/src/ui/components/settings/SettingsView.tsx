import { useEffect } from 'hono/jsx';

import { readSiteName, readTranslator } from '../../api/instanceSettings.ts';
import { useIsInstanceAdmin } from '../../hooks/useIsInstanceAdmin.ts';
import { Loading, Notice } from '../Notice.tsx';
import { cardClass, pageTitleClass } from '../styles.ts';
import {
  DEFAULT_SETTINGS_PAGE,
  SETTINGS_PAGES,
  settingsAccess,
  type SettingsFacts,
  type SettingsPageId,
} from './catalog.ts';
import { SETTINGS_TITLE_ID } from './focus.ts';
import { InstanceSettingsSection } from './InstanceSettingsSection.tsx';
import { AccountSettingsPage, FederationSettingsPage, PostingSettingsPage, ProfileSettingsPage } from './pages.tsx';
import { PluginInstallationsSettingsSection } from './PluginInstallationsSettingsSection.tsx';
import { PluginsSettingsSection } from './PluginsSettingsSection.tsx';
import { RegistrationSettingsSection } from './RegistrationSettingsSection.tsx';
import { SettingsMenu } from './SettingsMenu.tsx';
import { useSettingsFacts } from './useSettingsFacts.ts';

const Page = ({ id, facts }: Readonly<{ id: SettingsPageId; facts: SettingsFacts }>) => {
  switch (id) {
    case 'profile':
      return <ProfileSettingsPage />;
    case 'account':
      return <AccountSettingsPage facts={facts} />;
    case 'posting':
      return <PostingSettingsPage facts={facts} />;
    case 'my-plugins':
      return <PluginsSettingsSection />;
    case 'site':
      return <InstanceSettingsSection showsBotPersona={facts.aiAvailable === true} />;
    case 'users':
      return <RegistrationSettingsSection />;
    case 'federation':
      return <FederationSettingsPage />;
    case 'plugins':
      return <PluginInstallationsSettingsSection />;
  }
};

export const SettingsView = ({ pageId }: Readonly<{ pageId: SettingsPageId | undefined }>) => {
  const t = readTranslator(document);
  const admin = useIsInstanceAdmin();
  const facts = useSettingsFacts(admin.isAdmin);
  const isRoot = pageId === undefined;
  const current = pageId ?? DEFAULT_SETTINGS_PAGE;
  const access = settingsAccess(current, admin);
  const title = isRoot || access !== 'allowed' ? t('settingsView.title') : SETTINGS_PAGES[current].title;

  useEffect(() => {
    document.title = `${title} | ${readSiteName(document, window.location.host)}`;
  }, [title, pageId]);

  return (
    <div>
      <div class='mb-4 flex min-h-11 items-center gap-2'>
        {!isRoot && (
          <a
            href='/settings'
            aria-label='設定に戻る'
            class='-ml-2.5 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[14px] md:hidden'
          >
            <svg aria-hidden='true' class='h-5 w-5' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
              <path stroke-linecap='round' stroke-linejoin='round' stroke-width='1.7' d='M15 5l-7 7 7 7' />
            </svg>
          </a>
        )}
        <h1 id={SETTINGS_TITLE_ID} tabIndex={-1} class={`${pageTitleClass} !mb-0 focus-visible:outline-none`}>
          {title}
        </h1>
      </div>
      <div class='md:grid md:grid-cols-[210px_minmax(0,1fr)] md:items-start md:gap-5'>
        <div class={isRoot ? '' : 'hidden md:block'}>
          <SettingsMenu facts={facts} isAdmin={admin.isAdmin} current={current} isRoot={isRoot} />
        </div>
        <div class={`min-w-0 ${isRoot ? 'hidden md:block' : ''}`}>
          {access === 'checking' && <Loading />}
          {access === 'adminOnly' && (
            <div class={`${cardClass} px-5 py-4`}>
              <Notice tone='error'>この画面は管理者だけが利用できます</Notice>
            </div>
          )}
          {access === 'allowed' && <Page key={current} id={current} facts={facts} />}
        </div>
      </div>
    </div>
  );
};
