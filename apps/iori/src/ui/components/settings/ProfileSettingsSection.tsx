import { useEffect, useState } from 'hono/jsx';

import type { CredentialAccount } from '../../../adaptor/mastodon/entities.ts';
import type { Translator } from '../../../i18n/translator.ts';
import {
  fetchOwnBlueskyProfile,
  ownBlueskyProfileSaveFailureMessage,
  updateOwnBlueskyProfile,
} from '../../api/blueskyProfileClient.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import { fetchVerifyCredentials, isUnauthorizedError, updateProfile } from '../../api/mastodonClient.ts';
import { profileHeaderUrl } from '../../api/profileHeader.ts';
import { useBlueskyStatus } from '../../hooks/useBlueskyStatus.ts';
import { blueskyProfileImageProblem, buildBlueskyProfileFormData } from '../blueskyProfileEdit.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { Notice } from '../Notice.tsx';
import {
  blueskySyncTextProblem,
  type ProfileSyncForm,
  readProfileSyncForm,
  toBlueskyProfileSubmission,
} from '../profileBlueskySync.ts';
import { ProfileFormFields } from '../ProfileFormFields.tsx';
import { isEmptyProfileUpdate, profileImageProblem, toProfileUpdate } from '../profileUpdate.ts';
import { primaryButtonClass } from '../styles.ts';
import { rowListClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

type BlueskySyncProps = Readonly<{
  checked: boolean;
  onChange: (checked: boolean) => void;
}>;

type Props = Readonly<{
  me: CredentialAccount | undefined;
  loadFailed: boolean;
  isSubmitting: boolean;
  errorText: string | undefined;
  savedMessage: string | undefined;
  formKey: number;
  /** Bluesky のアカウントをつないでいるときだけ渡す。Bluesky へも同じ内容を保存するかの選択 */
  blueskySync?: BlueskySyncProps | undefined;
  isChanged: boolean;
  onEdit: (form: HTMLFormElement) => void;
  onSubmit: (e: Event) => void;
}>;

export const ProfileSettingsForm = (
  { me, loadFailed, isSubmitting, errorText, savedMessage, formKey, blueskySync, isChanged, onEdit, onSubmit }: Props,
) => {
  const t = readTranslator(document);
  return (
    <SettingsSection id='profile' title={t('profileSettings.title')}>
      {me === undefined
        ? (
          <p class='text-sm text-muted'>
            {loadFailed ? t('profileSettings.loadFailed') : t('common.loading')}
          </p>
        )
        : (
          <form
            key={formKey}
            onSubmit={onSubmit}
            onInput={(e: Event) => onEdit(e.currentTarget as HTMLFormElement)}
            onChange={(e: Event) => onEdit(e.currentTarget as HTMLFormElement)}
          >
            <div class={rowListClass}>
              <ProfileFormFields
                idPrefix='settings-profile'
                displayName={me.display_name}
                note={me.source.note}
                avatarUrl={me.avatar === '' ? undefined : me.avatar}
                headerUrl={profileHeaderUrl(me.header)}
              />
              {blueskySync !== undefined && (
                <SettingRow label={t('profileSettings.blueskySync')} htmlFor='settings-profile-bluesky'>
                  <input
                    id='settings-profile-bluesky'
                    type='checkbox'
                    role='switch'
                    checked={blueskySync.checked}
                    onChange={(e: Event) =>
                      blueskySync.onChange((e.currentTarget as HTMLInputElement).checked)}
                  />
                </SettingRow>
              )}
            </div>
            {errorText !== undefined && <Notice tone='error' class='pt-3'>{errorText}</Notice>}
            {savedMessage !== undefined && <Notice tone='success' class='pt-3'>{savedMessage}</Notice>}
            {(isChanged || blueskySync?.checked === true) && (
              <div class={sectionActionClass}>
                <button type='submit' disabled={isSubmitting} class={primaryButtonClass}>
                  {isSubmitting ? t('common.saving') : t('common.save')}
                </button>
              </div>
            )}
          </form>
        )}
    </SettingsSection>
  );
};

type BlueskyImages = Readonly<{ avatar: File | undefined; banner: File | undefined }>;

/** Bluesky は 1MB までの JPEG か PNG しか受け付けないので、送る前に縮めて確かめる */
const prepareBlueskyImages = async (
  form: ProfileSyncForm,
  t: Translator,
): Promise<Readonly<{ images: BlueskyImages; problem: string | undefined }>> => {
  const avatar = form.avatar === undefined ? undefined : await downscaleImageForUpload(form.avatar);
  const banner = form.header === undefined ? undefined : await downscaleImageForUpload(form.header);
  const problem =
    (avatar === undefined ? undefined : blueskyProfileImageProblem(avatar, t('profileSettings.blueskyAvatarName')))
      ?? (banner === undefined
        ? undefined
        : blueskyProfileImageProblem(banner, t('profileSettings.blueskyBannerName')));
  return { images: { avatar, banner }, problem };
};

type SectionProps = Readonly<{
  onLoaded?: (() => void) | undefined;
  onBlueskyProfileSaved?: (() => void) | undefined;
}>;

export const ProfileSettingsSection = ({ onLoaded, onBlueskyProfileSaved }: SectionProps) => {
  const t = readTranslator(document);
  const { status: blueskyStatus } = useBlueskyStatus();
  const [me, setMe] = useState<CredentialAccount | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);
  const [syncToBluesky, setSyncToBluesky] = useState(false);
  const [isChanged, setIsChanged] = useState(false);

  const blueskyConnected = blueskyStatus?.enabled === true;

  useEffect(() => {
    fetchVerifyCredentials().then((account) => {
      setMe(account);
      onLoaded?.();
    }, (error) => {
      if (isUnauthorizedError(error)) {
        window.location.href = '/sign-in';
        return;
      }
      setLoadFailed(true);
      onLoaded?.();
    });
  }, []);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (me === undefined || isSubmitting) return;
    setSavedMessage(undefined);
    setErrorText(undefined);
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const update = toProfileUpdate(form, { displayName: me.display_name, note: me.source.note });
    const syncForm = blueskyConnected && syncToBluesky ? readProfileSyncForm(form) : undefined;
    if (syncForm === undefined && isEmptyProfileUpdate(update)) return;
    setIsSubmitting(true);
    try {
      const imageProblem = await profileImageProblem(update);
      if (imageProblem !== undefined) {
        setErrorText(imageProblem);
        return;
      }
      // Bluesky に送れない内容は、片方だけ保存されて終わらないよう、どちらにも保存する前に止める
      const textProblem = syncForm === undefined ? undefined : blueskySyncTextProblem(syncForm);
      const prepared = syncForm === undefined || textProblem !== undefined
        ? undefined
        : await prepareBlueskyImages(syncForm, t);
      const problem = textProblem ?? prepared?.problem;
      if (problem !== undefined) {
        setErrorText(problem);
        return;
      }
      if (!isEmptyProfileUpdate(update)) setMe(await updateProfile(update));
      if (syncForm === undefined || prepared === undefined) {
        setIsChanged(false);
        setFormKey((key) => key + 1);
        setSavedMessage(t('profileSettings.saved'));
        return;
      }
      try {
        const current = await fetchOwnBlueskyProfile();
        await updateOwnBlueskyProfile(
          buildBlueskyProfileFormData(toBlueskyProfileSubmission(syncForm, prepared.images, current.cid)),
        );
      } catch (error) {
        console.error('Failed to save the Bluesky profile:', error);
        // 選んだ画像を残して、もう一度保存を押せばやり直せるようにする
        setErrorText(
          t('profileSettings.blueskySyncFailed', { reason: ownBlueskyProfileSaveFailureMessage(error) }),
        );
        return;
      }
      setIsChanged(false);
      setFormKey((key) => key + 1);
      setSavedMessage(t('profileSettings.savedWithBluesky'));
      onBlueskyProfileSaved?.();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (form: HTMLFormElement) => {
    if (me === undefined) return;
    const update = toProfileUpdate(new FormData(form), { displayName: me.display_name, note: me.source.note });
    setIsChanged(!isEmptyProfileUpdate(update));
    setSavedMessage(undefined);
  };

  return (
    <ProfileSettingsForm
      me={me}
      loadFailed={loadFailed}
      isSubmitting={isSubmitting}
      errorText={errorText}
      savedMessage={savedMessage}
      formKey={formKey}
      blueskySync={blueskyConnected ? { checked: syncToBluesky, onChange: setSyncToBluesky } : undefined}
      isChanged={isChanged}
      onEdit={handleEdit}
      onSubmit={handleSubmit}
    />
  );
};
