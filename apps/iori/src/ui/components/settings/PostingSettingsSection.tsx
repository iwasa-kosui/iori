import { useEffect, useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { fetchPreferences, isUnauthorizedError, savePreferences } from '../../api/mastodonClient.ts';
import { replaceDefaultPostVisibility } from '../../hooks/useDefaultPostVisibility.ts';
import { Notice } from '../Notice.tsx';
import { DEFAULT_POST_VISIBILITY, type PostVisibility } from '../postVisibility.ts';
import { PostVisibilitySelect } from '../PostVisibilitySelect.tsx';
import type { AutoSaveNotice } from './autoSave.ts';
import { SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import { useAutoSave } from './useAutoSave.ts';

type Props = Readonly<{
  title?: string | undefined;
  visibility: PostVisibility;
  loadFailed: boolean;
  isLoaded: boolean;
  notice: AutoSaveNotice | undefined;
  onChange: (visibility: PostVisibility) => void;
}>;

export const PostingSettingsView = ({ title, visibility, loadFailed, isLoaded, notice, onChange }: Props) => {
  const t = readTranslator(document);
  return (
    <SettingsSection id='posting' title={title ?? t('postingSettings.title')}>
      <SettingRow
        label={t('postingSettings.visibilityLabel')}
        hint={t('postingSettings.blueskyNotice')}
        status={notice?.kind === 'error' && <Notice tone='error'>{notice.message}</Notice>}
      >
        <PostVisibilitySelect
          value={visibility}
          onChange={onChange}
          name='defaultPostVisibility'
          id='settings-posting-visibility'
          disabled={!isLoaded}
        />
      </SettingRow>
      {loadFailed && <Notice tone='error'>{t('common.settingsLoadFailed')}</Notice>}
    </SettingsSection>
  );
};

const savePreference = async (visibility: PostVisibility): Promise<PostVisibility> => {
  const saved = await savePreferences({ defaultPostVisibility: visibility });
  replaceDefaultPostVisibility(saved.defaultPostVisibility);
  return saved.defaultPostVisibility;
};

export const PostingSettingsSection = ({ title }: Readonly<{ title?: string | undefined }>) => {
  const autoSave = useAutoSave<PostVisibility>(
    DEFAULT_POST_VISIBILITY,
    savePreference,
    (error) => error instanceof Error ? error.message : String(error),
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    fetchPreferences().then((preferences) => {
      autoSave.load(preferences.defaultPostVisibility);
      setIsLoaded(true);
    }, (error) => {
      if (isUnauthorizedError(error)) {
        window.location.href = '/sign-in';
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  return (
    <PostingSettingsView
      title={title}
      visibility={autoSave.value}
      loadFailed={loadFailed}
      isLoaded={isLoaded}
      notice={autoSave.notice}
      onChange={autoSave.change}
    />
  );
};
