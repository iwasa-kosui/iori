import { readTranslator } from '../../api/instanceSettings.ts';
import { secondaryButtonClass } from '../styles.ts';
import { rowListClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

export const SecuritySettingsSection = () => {
  const t = readTranslator(document);
  return (
    <SettingsSection id='security' title={t('securitySettings.title')}>
      <div class={rowListClass}>
        <SettingRow label={t('securitySettings.passkeys')}>
          <a
            href='/settings/passkeys'
            aria-label={t('securitySettings.managePasskeys')}
            class={secondaryButtonClass}
          >
            {t('securitySettings.manage')}
          </a>
        </SettingRow>
        <form method='post' action='/auth/sign-out' class='pt-3'>
          <button type='submit' class={secondaryButtonClass}>{t('securitySettings.signOut')}</button>
        </form>
      </div>
    </SettingsSection>
  );
};
