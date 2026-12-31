import { useEffect, useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { fetchPreferences, isUnauthorizedError, savePreferences } from '../../api/mastodonClient.ts';
import { replaceDefaultPostVisibility } from '../../hooks/useDefaultPostVisibility.ts';
import { leaveForSignIn } from '../../router/shownData.ts';
import { Notice } from '../Notice.tsx';
import type { PostVisibility } from '../postVisibility.ts';
import { hintClass } from '../styles.ts';
import { VISIBILITY_LABELS } from './catalog.ts';
import { radioRowClass, rowPaddingClass } from './SettingRow.tsx';
import { useAutoSave } from './useAutoSave.ts';

const OPTIONS: ReadonlyArray<Readonly<{ value: PostVisibility; description?: string }>> = [
  { value: 'public' },
  { value: 'unlisted', description: '公開タイムラインに表示されません' },
  { value: 'private' },
];

const savePreference = async (visibility: PostVisibility | undefined): Promise<PostVisibility> => {
  const saved = await savePreferences({ defaultPostVisibility: visibility! });
  replaceDefaultPostVisibility(saved.defaultPostVisibility);
  return saved.defaultPostVisibility;
};

export const PostingSettingsSection = ({ showsBlueskyNote }: Readonly<{ showsBlueskyNote: boolean }>) => {
  const t = readTranslator(document);
  const autoSave = useAutoSave<PostVisibility | undefined>(
    undefined,
    savePreference,
    () => '保存できませんでした',
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const isLoaded = autoSave.value !== undefined;

  useEffect(() => {
    fetchPreferences().then((preferences) => autoSave.load(preferences.defaultPostVisibility), (error) => {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  return (
    <div role='radiogroup' aria-labelledby='settings-visibility-title'>
      <p id='settings-visibility-title' class={`py-1.5 ${rowPaddingClass}`}>
        {t('postingSettings.visibilityLabel')}
      </p>
      {OPTIONS.map(({ value, description }) => (
        <label key={value} class={radioRowClass}>
          <input
            type='radio'
            name='defaultPostVisibility'
            value={value}
            class='h-5 w-5'
            checked={autoSave.value === value}
            disabled={!isLoaded}
            onChange={() => autoSave.change(value)}
          />
          <span>{VISIBILITY_LABELS[value]}</span>
          {description !== undefined && <span class={`col-start-2 ${hintClass}`}>{description}</span>}
        </label>
      ))}
      {showsBlueskyNote && (
        <p class={`pb-2 pt-1 ${hintClass} ${rowPaddingClass}`}>{t('postingSettings.blueskyNotice')}</p>
      )}
      {autoSave.notice?.kind === 'error' && (
        <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{autoSave.notice.message}</Notice>
      )}
      {loadFailed && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{t('common.settingsLoadFailed')}</Notice>}
    </div>
  );
};
