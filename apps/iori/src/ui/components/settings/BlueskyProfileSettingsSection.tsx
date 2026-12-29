import { useCallback, useEffect, useState } from 'hono/jsx';

import {
  fetchOwnBlueskyProfile,
  isBlueskyProfileConflictError,
  type OwnBlueskyProfile,
  ownBlueskyProfileSaveFailureMessage,
  updateOwnBlueskyProfile,
} from '../../api/blueskyProfileClient.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import type { BlueskyStatus } from '../../api/mastodonClient.ts';
import { useBlueskyStatus } from '../../hooks/useBlueskyStatus.ts';
import {
  BLUESKY_DESCRIPTION_MAX_GRAPHEMES,
  BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES,
  type BlueskyProfileEditState,
  blueskyProfileImageProblem,
  buildBlueskyProfileFormData,
  editStateAfterSave,
  editStateOfLoaded,
  graphemeCounterLabel,
  hasBlueskyImageChange,
  isWithinGraphemeLimit,
  selectedImageFile,
} from '../blueskyProfileEdit.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { ImageField } from '../ImageField.tsx';
import { Notice } from '../Notice.tsx';
import { inputClass, primaryButtonClass, secondaryButtonClass } from '../styles.ts';
import { hasChanges } from './hasChanges.ts';
import { rowListClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

const ID_PREFIX = 'bluesky-profile';
const IMAGE_ACCEPT = 'image/jpeg,image/png';

const counterClass = (text: string, max: number): string => isWithinGraphemeLimit(text, max) ? '' : 'text-danger';

type Props = Readonly<{
  profile: OwnBlueskyProfile | undefined;
  loadFailed: boolean;
  displayName: string;
  description: string;
  isSubmitting: boolean;
  errorText: string | undefined;
  isConflict: boolean;
  savedMessage: string | undefined;
  formKey: number;
  isChanged: boolean;
  onFormChange: (form: HTMLFormElement) => void;
  onReload: () => void;
  onDisplayNameInput: (value: string) => void;
  onDescriptionInput: (value: string) => void;
  onSubmit: (e: Event) => void;
}>;

export const BlueskyProfileSettingsForm = (
  {
    profile,
    loadFailed,
    displayName,
    description,
    isSubmitting,
    errorText,
    isConflict,
    savedMessage,
    formKey,
    isChanged,
    onFormChange,
    onReload,
    onDisplayNameInput,
    onDescriptionInput,
    onSubmit,
  }: Props,
) => {
  const t = readTranslator(document);
  return (
    <SettingsSection id='bluesky-profile' title={t('blueskyProfileSettings.title')}>
      {profile === undefined
        ? (
          <div class='space-y-3'>
            <p class='text-sm text-muted'>
              {loadFailed ? t('blueskyProfileSettings.loadFailed') : t('common.loading')}
            </p>
            {loadFailed && (
              <button type='button' class={secondaryButtonClass} onClick={onReload}>
                {t('blueskyProfileSettings.retry')}
              </button>
            )}
          </div>
        )
        : (
          <form
            key={formKey}
            onSubmit={onSubmit}
            onChange={(e: Event) => onFormChange(e.currentTarget as HTMLFormElement)}
          >
            <div class={rowListClass}>
              <SettingRow
                label={t('blueskyProfileSettings.displayName')}
                htmlFor={`${ID_PREFIX}-display-name`}
                hint={
                  <span class={counterClass(displayName, BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES)}>
                    {graphemeCounterLabel(displayName, BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES)}
                  </span>
                }
                wide
              >
                <input
                  id={`${ID_PREFIX}-display-name`}
                  type='text'
                  name='display_name'
                  value={displayName}
                  onInput={(e: Event) => onDisplayNameInput((e.currentTarget as HTMLInputElement).value)}
                  class={inputClass}
                />
              </SettingRow>
              <SettingRow
                label={t('blueskyProfileSettings.description')}
                htmlFor={`${ID_PREFIX}-description`}
                hint={
                  <span class={counterClass(description, BLUESKY_DESCRIPTION_MAX_GRAPHEMES)}>
                    {graphemeCounterLabel(description, BLUESKY_DESCRIPTION_MAX_GRAPHEMES)}
                  </span>
                }
                stacked
              >
                <textarea
                  id={`${ID_PREFIX}-description`}
                  name='description'
                  value={description}
                  rows={3}
                  onInput={(e: Event) => onDescriptionInput((e.currentTarget as HTMLTextAreaElement).value)}
                  class={inputClass}
                />
              </SettingRow>
              <SettingRow label={t('blueskyProfileSettings.avatar')}>
                <ImageField
                  id={`${ID_PREFIX}-avatar`}
                  name='avatar'
                  label={t('blueskyProfileSettings.avatar')}
                  accept={IMAGE_ACCEPT}
                  shape='avatar'
                  currentUrl={profile.avatar ?? undefined}
                  currentAlt={t('blueskyProfileSettings.currentAvatarAlt')}
                />
              </SettingRow>
              {profile.avatar !== null && (
                <SettingRow label={t('blueskyProfileSettings.removeAvatar')} htmlFor={`${ID_PREFIX}-remove-avatar`}>
                  <input id={`${ID_PREFIX}-remove-avatar`} type='checkbox' name='remove_avatar' />
                </SettingRow>
              )}
              <SettingRow label={t('blueskyProfileSettings.banner')}>
                <ImageField
                  id={`${ID_PREFIX}-banner`}
                  name='banner'
                  label={t('blueskyProfileSettings.banner')}
                  accept={IMAGE_ACCEPT}
                  shape='banner'
                  currentUrl={profile.banner ?? undefined}
                  currentAlt={t('blueskyProfileSettings.currentBannerAlt')}
                />
              </SettingRow>
              {profile.banner !== null && (
                <SettingRow label={t('blueskyProfileSettings.removeBanner')} htmlFor={`${ID_PREFIX}-remove-banner`}>
                  <input id={`${ID_PREFIX}-remove-banner`} type='checkbox' name='remove_banner' />
                </SettingRow>
              )}
            </div>
            {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
            {isConflict && (
              <button type='button' class={secondaryButtonClass} onClick={onReload}>
                {t('blueskyProfileSettings.reloadAfterConflict')}
              </button>
            )}
            {savedMessage !== undefined && <Notice tone='success'>{savedMessage}</Notice>}
            {isChanged && (
              <div class={sectionActionClass}>
                <button
                  type='submit'
                  disabled={isSubmitting
                    || !isWithinGraphemeLimit(displayName, BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES)
                    || !isWithinGraphemeLimit(description, BLUESKY_DESCRIPTION_MAX_GRAPHEMES)}
                  class={primaryButtonClass}
                >
                  {isSubmitting ? t('common.saving') : t('common.save')}
                </button>
              </div>
            )}
          </form>
        )}
    </SettingsSection>
  );
};

type EditorProps = Readonly<{
  /** ほかのフォームから Bluesky のプロフィールを保存したときに増える。変わったら読み込み直す */
  revision: number;
}>;

const BlueskyProfileSettingsEditor = ({ revision }: EditorProps) => {
  const t = readTranslator(document);
  const [edit, setEdit] = useState<BlueskyProfileEditState<OwnBlueskyProfile> | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [isConflict, setIsConflict] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);
  const [hasImageChange, setHasImageChange] = useState(false);

  const profile = edit?.profile;
  const displayName = edit?.form.displayName ?? '';
  const description = edit?.form.description ?? '';

  const setFormValue = (patch: Partial<BlueskyProfileEditState<OwnBlueskyProfile>['form']>) =>
    setEdit((prev) => prev === undefined ? prev : { ...prev, form: { ...prev.form, ...patch } });

  const load = useCallback(async () => {
    setEdit(editStateOfLoaded(await fetchOwnBlueskyProfile()));
    setLoadFailed(false);
    setIsConflict(false);
    setErrorText(undefined);
    setHasImageChange(false);
    setFormKey((key) => key + 1);
  }, []);

  const reload = useCallback(() => {
    setLoadFailed(false);
    load().catch((error) => {
      console.error('Failed to load the Bluesky profile:', error);
      setLoadFailed(true);
      setErrorText(t('blueskyProfileSettings.loadFailed'));
    });
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload, revision]);

  const prepareImage = async (
    value: FormDataEntryValue | null,
    label: string,
  ): Promise<Readonly<{ file: File | undefined; problem: string | undefined }>> => {
    const selected = selectedImageFile(value);
    if (selected === undefined) return { file: undefined, problem: undefined };
    const file = await downscaleImageForUpload(selected);
    return { file, problem: blueskyProfileImageProblem(file, label) };
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isSubmitting || profile === undefined) return;
    const form = new FormData(e.currentTarget as HTMLFormElement);
    setSavedMessage(undefined);
    setErrorText(undefined);
    setIsConflict(false);
    setIsSubmitting(true);
    try {
      const avatar = await prepareImage(form.get('avatar'), t('blueskyProfileSettings.avatarName'));
      const banner = await prepareImage(form.get('banner'), t('blueskyProfileSettings.bannerName'));
      const problem = avatar.problem ?? banner.problem;
      if (problem !== undefined) {
        setErrorText(problem);
        return;
      }
      const saved = await updateOwnBlueskyProfile(buildBlueskyProfileFormData({
        displayName,
        description,
        avatar: avatar.file,
        banner: banner.file,
        removeAvatar: form.get('remove_avatar') !== null,
        removeBanner: form.get('remove_banner') !== null,
        swapCid: profile.cid,
      }));
      setHasImageChange(false);
      setFormKey((key) => key + 1);
      setSavedMessage(t('blueskyProfileSettings.saved'));
      const refetched = await fetchOwnBlueskyProfile().catch((error) => {
        console.error('Failed to reload the Bluesky profile:', error);
        return undefined;
      });
      setEdit((prev) => prev === undefined ? prev : editStateAfterSave(prev, saved, refetched));
    } catch (error) {
      setErrorText(ownBlueskyProfileSaveFailureMessage(error));
      setIsConflict(isBlueskyProfileConflictError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BlueskyProfileSettingsForm
      profile={profile}
      loadFailed={loadFailed}
      displayName={displayName}
      description={description}
      isSubmitting={isSubmitting}
      errorText={errorText}
      isConflict={isConflict}
      savedMessage={savedMessage}
      formKey={formKey}
      isChanged={profile !== undefined
        && (hasImageChange
          || hasChanges([profile.displayName, profile.description], [displayName, description]))}
      onFormChange={(form) => setHasImageChange(hasBlueskyImageChange(new FormData(form)))}
      onReload={reload}
      onDisplayNameInput={(value) => setFormValue({ displayName: value })}
      onDescriptionInput={(value) => setFormValue({ description: value })}
      onSubmit={handleSubmit}
    />
  );
};

type GateProps = Readonly<{
  status: BlueskyStatus | undefined;
  revision?: number | undefined;
}>;

// status.enabled は、ログイン中のユーザーが Bluesky のアカウントをつないでいるときだけ true になる
export const BlueskyProfileSettingsGate = ({ status, revision }: GateProps) =>
  status?.enabled === true ? <BlueskyProfileSettingsEditor revision={revision ?? 0} /> : null;

type SectionProps = Readonly<{ revision?: number | undefined }>;

export const BlueskyProfileSettingsSection = ({ revision }: SectionProps) => {
  const { status } = useBlueskyStatus();
  return <BlueskyProfileSettingsGate status={status} revision={revision} />;
};
