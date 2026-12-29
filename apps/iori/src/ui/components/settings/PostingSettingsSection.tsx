import { useEffect, useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { fetchPreferences, isUnauthorizedError, savePreferences } from '../../api/mastodonClient.ts';
import { replaceDefaultPostVisibility } from '../../hooks/useDefaultPostVisibility.ts';
import { Notice } from '../Notice.tsx';
import { DEFAULT_POST_VISIBILITY, type PostVisibility } from '../postVisibility.ts';
import { PostVisibilitySelect } from '../PostVisibilitySelect.tsx';
import { primaryButtonClass } from '../styles.ts';
import { hasChanges } from './hasChanges.ts';
import { rowListClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

type Props = Readonly<{
  visibility: PostVisibility;
  loadFailed: boolean;
  isSaving: boolean;
  savedMessage: string | undefined;
  errorText: string | undefined;
  isChanged: boolean;
  onChange: (visibility: PostVisibility) => void;
  onSave: () => void;
}>;

export const PostingSettingsView = (
  { visibility, loadFailed, isSaving, savedMessage, errorText, isChanged, onChange, onSave }: Props,
) => {
  const t = readTranslator(document);
  return (
    <SettingsSection id='posting' title={t('postingSettings.title')}>
      <div class={rowListClass}>
        <SettingRow label={t('postingSettings.visibilityLabel')} hint={t('postingSettings.blueskyNotice')}>
          <PostVisibilitySelect
            value={visibility}
            onChange={onChange}
            name='defaultPostVisibility'
            id='settings-posting-visibility'
          />
        </SettingRow>
      </div>
      {loadFailed && <Notice tone='error'>{t('common.settingsLoadFailed')}</Notice>}
      {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
      {savedMessage !== undefined && <Notice tone='success'>{savedMessage}</Notice>}
      {isChanged && (
        <div class={sectionActionClass}>
          <button type='button' disabled={isSaving} onClick={onSave} class={primaryButtonClass}>
            {isSaving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      )}
    </SettingsSection>
  );
};

export const PostingSettingsSection = () => {
  const t = readTranslator(document);
  const [visibility, setVisibility] = useState<PostVisibility>(DEFAULT_POST_VISIBILITY);
  const [savedVisibility, setSavedVisibility] = useState<PostVisibility>(DEFAULT_POST_VISIBILITY);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchPreferences().then((preferences) => {
      setVisibility(preferences.defaultPostVisibility);
      setSavedVisibility(preferences.defaultPostVisibility);
    }, (error) => {
      if (isUnauthorizedError(error)) {
        window.location.href = '/sign-in';
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  const handleChange = (next: PostVisibility) => {
    setVisibility(next);
    setSavedMessage(undefined);
    setErrorText(undefined);
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSavedMessage(undefined);
    setErrorText(undefined);
    try {
      const saved = await savePreferences({ defaultPostVisibility: visibility });
      setVisibility(saved.defaultPostVisibility);
      setSavedVisibility(saved.defaultPostVisibility);
      setLoadFailed(false);
      replaceDefaultPostVisibility(saved.defaultPostVisibility);
      setSavedMessage(t('common.saved'));
    } catch (error) {
      if (isUnauthorizedError(error)) {
        window.location.href = '/sign-in';
        return;
      }
      setErrorText(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PostingSettingsView
      visibility={visibility}
      loadFailed={loadFailed}
      isSaving={isSaving}
      savedMessage={savedMessage}
      errorText={errorText}
      isChanged={loadFailed || hasChanges(savedVisibility, visibility)}
      onChange={handleChange}
      onSave={handleSave}
    />
  );
};
