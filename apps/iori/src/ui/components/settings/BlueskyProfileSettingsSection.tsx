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
  isBlueskyProfileChanged,
  isWithinGraphemeLimit,
} from '../blueskyProfileEdit.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { Notice } from '../Notice.tsx';
import { inputClass, primaryButtonClass, secondaryButtonClass } from '../styles.ts';
import { isImageSlotChanged, selectedFileOf } from '../upload/imageSlot.ts';
import { ProfileImagesEditor } from '../upload/ProfileImagesEditor.tsx';
import { type PreparedImage, useImageSlot, type UseImageSlotReturn } from '../upload/useImageSlot.ts';
import { sectionActionClass, SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';
import { SettingsSection } from './SettingsSection.tsx';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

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
  avatar: UseImageSlotReturn;
  banner: UseImageSlotReturn;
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
    avatar,
    banner,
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
          <form key={formKey} onSubmit={onSubmit}>
            <ProfileImagesEditor
              banner={{
                label: t('blueskyProfileSettings.banner'),
                accept: IMAGE_ACCEPT,
                currentUrl: profile.banner ?? undefined,
                canRemove: true,
                control: banner,
              }}
              avatar={{
                label: t('blueskyProfileSettings.avatar'),
                accept: IMAGE_ACCEPT,
                currentUrl: profile.avatar ?? undefined,
                canRemove: true,
                control: avatar,
              }}
            />
            <div class='pt-3'>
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
                  value={description}
                  rows={4}
                  onInput={(e: Event) => onDescriptionInput((e.currentTarget as HTMLTextAreaElement).value)}
                  class={inputClass}
                />
              </SettingRow>
            </div>
            {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
            {isConflict && (
              <button type='button' class={secondaryButtonClass} onClick={onReload}>
                {t('blueskyProfileSettings.reloadAfterConflict')}
              </button>
            )}
            {savedMessage !== undefined && <Notice tone='success' class='pt-2' takeFocus>{savedMessage}</Notice>}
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

// Bluesky は 1MB までの JPEG か PNG しか受け付けないので、選んだ時点で縮めて確かめる
const prepareBlueskyImage = (label: string) => async (file: File): Promise<PreparedImage> => {
  const resized = await downscaleImageForUpload(file);
  const problem = blueskyProfileImageProblem(resized, label);
  return problem === undefined ? { file: resized } : { problem };
};
const prepareBlueskyAvatar = prepareBlueskyImage('アバター');
const prepareBlueskyBanner = prepareBlueskyImage('バナー');

const BlueskyProfileSettingsEditor = ({ revision }: EditorProps) => {
  const t = readTranslator(document);
  const [edit, setEdit] = useState<BlueskyProfileEditState<OwnBlueskyProfile> | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [isConflict, setIsConflict] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);
  const avatar = useImageSlot(prepareBlueskyAvatar);
  const banner = useImageSlot(prepareBlueskyBanner);

  const profile = edit?.profile;
  const displayName = edit?.form.displayName ?? '';
  const description = edit?.form.description ?? '';
  const isChanged = profile !== undefined
    && isBlueskyProfileChanged(
      profile,
      { displayName, description },
      isImageSlotChanged(avatar.slot) || isImageSlotChanged(banner.slot),
    );
  useUnsavedWarning(isChanged);

  const setFormValue = (patch: Partial<BlueskyProfileEditState<OwnBlueskyProfile>['form']>) => {
    setSavedMessage(undefined);
    setEdit((prev) => prev === undefined ? prev : { ...prev, form: { ...prev.form, ...patch } });
  };

  const load = useCallback(async () => {
    setEdit(editStateOfLoaded(await fetchOwnBlueskyProfile()));
    setLoadFailed(false);
    setIsConflict(false);
    setErrorText(undefined);
    avatar.reset();
    banner.reset();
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

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isSubmitting || profile === undefined) return;
    setSavedMessage(undefined);
    setErrorText(undefined);
    setIsConflict(false);
    setIsSubmitting(true);
    avatar.upload();
    banner.upload();
    try {
      const saved = await updateOwnBlueskyProfile(buildBlueskyProfileFormData({
        displayName,
        description,
        avatar: selectedFileOf(avatar.slot),
        banner: selectedFileOf(banner.slot),
        removeAvatar: avatar.slot.kind === 'removal',
        removeBanner: banner.slot.kind === 'removal',
        swapCid: profile.cid,
      }));
      const refetched = await fetchOwnBlueskyProfile().catch((error) => {
        console.error('Failed to reload the Bluesky profile:', error);
        return undefined;
      });
      setEdit((prev) => prev === undefined ? prev : editStateAfterSave(prev, saved, refetched));
      avatar.reset();
      banner.reset();
      setFormKey((key) => key + 1);
      setSavedMessage(t('blueskyProfileSettings.saved'));
      notifySettingsChanged();
    } catch (error) {
      avatar.fail('');
      banner.fail('');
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
      isChanged={isChanged}
      avatar={avatar}
      banner={banner}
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
