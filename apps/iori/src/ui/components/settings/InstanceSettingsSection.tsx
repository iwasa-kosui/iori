import { useEffect, useState } from 'hono/jsx';

import { InstanceLocale } from '../../../domain/instanceSettings/instanceSettings.ts';
import type { Translator } from '../../../i18n/translator.ts';
import { timeZoneOptions } from '../../api/digestSettings.ts';
import {
  fetchInstanceSettingsOrThrow,
  type InstanceSettingsBody,
  isShownInFrame,
  readTranslator,
  saveInstanceSettings,
  supportedTimeZones,
} from '../../api/instanceSettings.ts';
import { requireFullLoad } from '../../router/navigate.ts';
import { Notice } from '../Notice.tsx';
import { SaveBar } from '../SaveBar.tsx';
import { inputClass, selectClass } from '../styles.ts';
import { focusTitleIfLost } from './focus.ts';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import { TextDrafts } from './textDrafts.ts';
import { useAutoSave } from './useAutoSave.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

export type InstanceTextField = 'siteName' | 'siteDescription' | 'aboutText' | 'botPersona';

type Props = Readonly<{
  t: Translator;
  /** 保存した値に、保存していない文章を重ねたもの */
  settings: InstanceSettingsBody;
  isLoaded: boolean;
  loadFailed: boolean;
  isSaving: boolean;
  errorText: string | undefined;
  isChanged: boolean;
  timeZones: readonly string[];
  showsBotPersona: boolean;
  onTextChange: (field: InstanceTextField, value: string) => void;
  onTimeZoneChange: (timeZone: string) => void;
  onSave: () => void;
  onReset: () => void;
}>;

const emptySettings: InstanceSettingsBody = {
  siteName: '',
  siteDescription: '',
  aboutText: '',
  timeZone: 'UTC',
  locale: 'ja',
  botPersona: '',
};

const valueOf = (event: Event): string => (event.target as HTMLInputElement).value;

export const InstanceSettingsView = (
  {
    t,
    settings,
    isLoaded,
    loadFailed,
    isSaving,
    errorText,
    isChanged,
    timeZones,
    showsBotPersona,
    onTextChange,
    onTimeZoneChange,
    onSave,
    onReset,
  }: Props,
) => (
  <form
    onSubmit={(event: Event) => {
      event.preventDefault();
      onSave();
    }}
  >
    <SettingsSection id='instance'>
      <SettingRow label={t('instanceSettings.siteName')} htmlFor='settings-instance-site-name' wide>
        <input
          id='settings-instance-site-name'
          type='text'
          value={settings.siteName}
          maxLength={100}
          required
          disabled={!isLoaded}
          onInput={(e: Event) => onTextChange('siteName', valueOf(e))}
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
          onInput={(e: Event) => onTextChange('siteDescription', valueOf(e))}
          class={inputClass}
        />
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
          rows={5}
          maxLength={10000}
          disabled={!isLoaded}
          onInput={(e: Event) => onTextChange('aboutText', valueOf(e))}
          class={`${inputClass} resize-y`}
        />
      </SettingRow>
      <SettingRow label={t('instanceSettings.timeZone')} htmlFor='settings-instance-time-zone'>
        <select
          id='settings-instance-time-zone'
          disabled={!isLoaded}
          onChange={(e: Event) => onTimeZoneChange(valueOf(e))}
          class={selectClass}
        >
          {timeZoneOptions(timeZones, settings.timeZone).map((timeZone) => (
            <option key={timeZone} value={timeZone} selected={timeZone === settings.timeZone}>{timeZone}</option>
          ))}
        </select>
      </SettingRow>
      {InstanceLocale.values.length > 1 && (
        <SettingRow label={t('instanceSettings.locale')}>
          <span>{t('instanceSettings.localeJa')}</span>
        </SettingRow>
      )}
      {loadFailed && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{t('common.settingsLoadFailed')}</Notice>}
    </SettingsSection>
    {showsBotPersona && (
      <SettingsSection id='instance-ai' title='AI'>
        <SettingRow
          label={t('instanceSettings.botPersona')}
          htmlFor='settings-instance-bot-persona'
          hint={t('instanceSettings.botPersonaHint')}
          stacked
        >
          <textarea
            id='settings-instance-bot-persona'
            value={settings.botPersona}
            rows={5}
            maxLength={10000}
            disabled={!isLoaded}
            onInput={(e: Event) => onTextChange('botPersona', valueOf(e))}
            class={`${inputClass} resize-y`}
          />
        </SettingRow>
      </SettingsSection>
    )}
    {errorText !== undefined && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{errorText}</Notice>}
    {isLoaded && isChanged && <SaveBar onReset={onReset} isSaving={isSaving} />}
  </form>
);

export const InstanceSettingsSection = ({ showsBotPersona }: Readonly<{ showsBotPersona: boolean }>) => {
  const t = readTranslator(document);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drafts, setDrafts] = useState<TextDrafts<InstanceTextField>>(TextDrafts.empty);
  const autoSave = useAutoSave<InstanceSettingsBody>(
    emptySettings,
    async (next) => {
      const outcome = await saveInstanceSettings(next, t);
      if (!outcome.ok) throw new Error(outcome.message);
      return { ...outcome.settings, botPersona: outcome.settings.botPersona ?? '' };
    },
    (error) => (error as Error).message,
    (saved, sent) => {
      // 枠のサイト名と時刻帯は、HTML を取り直すまで替わらない
      if (!isShownInFrame(document, saved)) requireFullLoad();
      setDrafts((current) => TextDrafts.settle(current, sent));
      focusTitleIfLost();
    },
  );

  useEffect(() => {
    fetchInstanceSettingsOrThrow().then(
      ({ siteName, siteDescription, aboutText, timeZone, locale, botPersona }) => {
        autoSave.load({ siteName, siteDescription, aboutText, timeZone, locale, botPersona: botPersona ?? '' });
        setIsLoaded(true);
      },
      () => setLoadFailed(true),
    );
  }, []);

  const isChanged = !TextDrafts.isEmpty(TextDrafts.unsaved(drafts, autoSave.saved, autoSave.sending));
  useUnsavedWarning(isChanged);

  return (
    <InstanceSettingsView
      t={t}
      settings={{ ...autoSave.value, ...drafts }}
      isLoaded={isLoaded}
      loadFailed={loadFailed}
      isSaving={autoSave.isSaving}
      errorText={autoSave.notice?.kind === 'error' ? autoSave.notice.message : undefined}
      isChanged={isChanged}
      timeZones={['UTC', ...supportedTimeZones().filter((timeZone) => timeZone !== 'UTC')]}
      showsBotPersona={showsBotPersona}
      onTextChange={(field, value) =>
        setDrafts((current) => TextDrafts.edit(current, field, autoSave.saved[field], value, autoSave.sending))}
      onTimeZoneChange={(timeZone) => autoSave.update((current) => ({ ...current, timeZone }))}
      onSave={() => autoSave.update((current) => ({ ...current, ...drafts }))}
      onReset={() => {
        setDrafts(TextDrafts.empty());
        focusTitleIfLost();
      }}
    />
  );
};
