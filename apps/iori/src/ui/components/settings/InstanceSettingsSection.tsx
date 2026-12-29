import { useEffect, useState } from 'hono/jsx';

import type { Translator } from '../../../i18n/translator.ts';
import {
  fetchInstanceSettingsOrThrow,
  type InstanceSettingsBody,
  readTranslator,
  saveInstanceSettings,
  supportedTimeZones,
} from '../../api/instanceSettings.ts';
import { Notice } from '../Notice.tsx';
import { inputClass, primaryButtonClass } from '../styles.ts';
import { hasChanges } from './hasChanges.ts';
import { rowListClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

type Props = Readonly<{
  t: Translator;
  settings: InstanceSettingsBody;
  isLoaded: boolean;
  loadFailed: boolean;
  isSaving: boolean;
  savedMessage: string | undefined;
  errorText: string | undefined;
  isChanged: boolean;
  timeZones: readonly string[];
  onChange: (settings: InstanceSettingsBody) => void;
  onSave: () => void;
}>;

const emptySettings: InstanceSettingsBody = {
  siteName: '',
  siteDescription: '',
  aboutText: '',
  timeZone: 'UTC',
  locale: 'ja',
  botPersona: '',
};

export const InstanceSettingsView = (
  { t, settings, isLoaded, loadFailed, isSaving, savedMessage, errorText, isChanged, timeZones, onChange, onSave }:
    Props,
) => (
  <SettingsSection id='instance' title={t('instanceSettings.title')}>
    <div class={rowListClass}>
      <SettingRow label={t('instanceSettings.siteName')} htmlFor='settings-instance-site-name' wide>
        <input
          id='settings-instance-site-name'
          type='text'
          value={settings.siteName}
          maxLength={100}
          disabled={!isLoaded}
          onInput={(e: Event) => onChange({ ...settings, siteName: (e.target as HTMLInputElement).value })}
          class={inputClass}
        />
      </SettingRow>
      <SettingRow label={t('instanceSettings.siteDescription')} htmlFor='settings-instance-site-description' wide>
        <input
          id='settings-instance-site-description'
          type='text'
          value={settings.siteDescription}
          maxLength={500}
          disabled={!isLoaded}
          onInput={(e: Event) => onChange({ ...settings, siteDescription: (e.target as HTMLInputElement).value })}
          class={inputClass}
        />
      </SettingRow>
      <SettingRow label={t('instanceSettings.timeZone')} htmlFor='settings-instance-time-zone' wide>
        <input
          id='settings-instance-time-zone'
          type='text'
          value={settings.timeZone}
          list={timeZones.length > 0 ? 'settings-instance-time-zone-options' : undefined}
          placeholder='Asia/Tokyo'
          disabled={!isLoaded}
          onInput={(e: Event) => onChange({ ...settings, timeZone: (e.target as HTMLInputElement).value })}
          class={inputClass}
        />
        {timeZones.length > 0 && (
          <datalist id='settings-instance-time-zone-options'>
            {timeZones.map((timeZone) => <option key={timeZone} value={timeZone} />)}
          </datalist>
        )}
      </SettingRow>
      <SettingRow label={t('instanceSettings.locale')} htmlFor='settings-instance-locale' wide>
        <select
          id='settings-instance-locale'
          value={settings.locale}
          disabled={!isLoaded}
          onChange={() => onChange({ ...settings, locale: 'ja' })}
          class={inputClass}
        >
          <option value='ja'>{t('instanceSettings.localeJa')}</option>
        </select>
      </SettingRow>
      <SettingRow
        label={t('instanceSettings.aboutText')}
        htmlFor='settings-instance-about-text'
        hint={t('instanceSettings.aboutTextHint')}
        stacked
      >
        <textarea
          id='settings-instance-about-text'
          value={settings.aboutText}
          rows={6}
          maxLength={10000}
          disabled={!isLoaded}
          onInput={(e: Event) => onChange({ ...settings, aboutText: (e.target as HTMLTextAreaElement).value })}
          class={`${inputClass} resize-y`}
        />
      </SettingRow>
      <SettingRow
        label={t('instanceSettings.botPersona')}
        htmlFor='settings-instance-bot-persona'
        hint={t('instanceSettings.botPersonaHint')}
        stacked
      >
        <textarea
          id='settings-instance-bot-persona'
          value={settings.botPersona}
          rows={6}
          maxLength={10000}
          disabled={!isLoaded}
          onInput={(e: Event) => onChange({ ...settings, botPersona: (e.target as HTMLTextAreaElement).value })}
          class={`${inputClass} resize-y`}
        />
      </SettingRow>
    </div>
    {loadFailed && <Notice tone='error'>{t('common.settingsLoadFailed')}</Notice>}
    {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
    {savedMessage !== undefined && <Notice tone='success'>{savedMessage}</Notice>}
    {isChanged && (
      <div class={sectionActionClass}>
        <button type='button' disabled={!isLoaded || isSaving} onClick={onSave} class={primaryButtonClass}>
          {isSaving ? t('common.saving') : t('common.save')}
        </button>
      </div>
    )}
  </SettingsSection>
);

export const InstanceSettingsSection = () => {
  const t = readTranslator(document);
  const [settings, setSettings] = useState<InstanceSettingsBody>(emptySettings);
  const [savedSettings, setSavedSettings] = useState<InstanceSettingsBody>(emptySettings);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchInstanceSettingsOrThrow().then(
      (loaded) => {
        const initial = { ...loaded, botPersona: loaded.botPersona ?? '' };
        setSettings(initial);
        setSavedSettings(initial);
        setIsLoaded(true);
      },
      () => setLoadFailed(true),
    );
  }, []);

  const handleChange = (next: InstanceSettingsBody) => {
    setSettings(next);
    setSavedMessage(undefined);
    setErrorText(undefined);
  };

  const handleSave = async () => {
    if (isSaving || !isLoaded) return;
    setIsSaving(true);
    setSavedMessage(undefined);
    setErrorText(undefined);
    const outcome = await saveInstanceSettings(settings, t);
    setIsSaving(false);
    if (outcome.ok) {
      setSettings(outcome.settings);
      setSavedSettings(outcome.settings);
      setSavedMessage(t('common.saved'));
    } else {
      setErrorText(outcome.message);
    }
  };

  return (
    <InstanceSettingsView
      t={t}
      settings={settings}
      isLoaded={isLoaded}
      loadFailed={loadFailed}
      isSaving={isSaving}
      savedMessage={savedMessage}
      errorText={errorText}
      isChanged={isLoaded && hasChanges(savedSettings, settings)}
      timeZones={supportedTimeZones()}
      onChange={handleChange}
      onSave={handleSave}
    />
  );
};
