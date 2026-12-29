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
import { isEmptyProfileUpdate, profileImageProblem, toProfileUpdate } from '../profileUpdate.ts';
import { SaveBar } from '../SaveBar.tsx';
import { inputClass } from '../styles.ts';
import { isImageSlotChanged, withImageSlots } from '../upload/imageSlot.ts';
import { ProfileImagesEditor } from '../upload/ProfileImagesEditor.tsx';
import { type PreparedImage, useImageSlot, type UseImageSlotReturn } from '../upload/useImageSlot.ts';
import { SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';
import { SettingsSection } from './SettingsSection.tsx';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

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
  avatar: UseImageSlotReturn;
  header: UseImageSlotReturn;
  onEdit: (form: HTMLFormElement) => void;
  onSubmit: (e: Event) => void;
  onReset: () => void;
}>;

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';

export const ProfileSettingsForm = (
  {
    me,
    loadFailed,
    isSubmitting,
    errorText,
    savedMessage,
    formKey,
    blueskySync,
    isChanged,
    avatar,
    header,
    onEdit,
    onSubmit,
    onReset,
  }: Props,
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
          >
            <ProfileImagesEditor
              banner={{
                label: 'バナー',
                accept: ACCEPT,
                currentUrl: profileHeaderUrl(me.header),
                canRemove: true,
                control: header,
              }}
              avatar={{
                label: 'プロフィール画像',
                accept: ACCEPT,
                currentUrl: me.avatar === '' ? undefined : me.avatar,
                canRemove: false,
                control: avatar,
              }}
            />
            <div class='pt-3'>
              <SettingRow label='表示名' htmlFor='settings-profile-display-name' wide>
                <input
                  id='settings-profile-display-name'
                  type='text'
                  name='display_name'
                  value={me.display_name}
                  class={inputClass}
                />
              </SettingRow>
              <SettingRow label='自己紹介' htmlFor='settings-profile-note' stacked>
                <textarea
                  id='settings-profile-note'
                  name='note'
                  value={me.source.note}
                  rows={4}
                  class={inputClass}
                />
              </SettingRow>
              {blueskySync !== undefined && (
                <SettingRow label={t('profileSettings.blueskySync')} htmlFor='settings-profile-bluesky' inline>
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
            {savedMessage !== undefined && <Notice tone='success' class='pt-2' takeFocus>{savedMessage}</Notice>}
            {(isChanged || blueskySync?.checked === true) && <SaveBar onReset={onReset} isSaving={isSubmitting} />}
          </form>
        )}
    </SettingsSection>
  );
};

// 形式と容量の上限はドメインの検査に任せる
const prepareProfileImage = (label: 'avatar' | 'header') => async (file: File): Promise<PreparedImage> => {
  const problem = await profileImageProblem({ [label]: file });
  return problem === undefined ? { file } : { problem };
};
const prepareAvatar = prepareProfileImage('avatar');
const prepareHeader = prepareProfileImage('header');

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
  const [isTextChanged, setIsTextChanged] = useState(false);
  const avatar = useImageSlot(prepareAvatar);
  const header = useImageSlot(prepareHeader);

  const blueskyConnected = blueskyStatus?.enabled === true;
  const isChanged = isTextChanged || isImageSlotChanged(avatar.slot) || isImageSlotChanged(header.slot);
  useUnsavedWarning(isChanged);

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

  const failImages = (reason: string) => {
    avatar.fail(reason);
    header.fail(reason);
  };

  const discard = () => {
    setIsTextChanged(false);
    setSyncToBluesky(false);
    setErrorText(undefined);
    avatar.reset();
    header.reset();
    setFormKey((key) => key + 1);
  };

  const finish = (message: string) => {
    setIsTextChanged(false);
    avatar.reset();
    header.reset();
    setFormKey((key) => key + 1);
    setSavedMessage(message);
    notifySettingsChanged();
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (me === undefined || isSubmitting) return;
    setSavedMessage(undefined);
    setErrorText(undefined);
    const form = withImageSlots(new FormData(e.currentTarget as HTMLFormElement), {
      avatar: avatar.slot,
      header: header.slot,
    });
    const update = toProfileUpdate(form, { displayName: me.display_name, note: me.source.note });
    const syncForm = blueskyConnected && syncToBluesky ? readProfileSyncForm(form) : undefined;
    if (syncForm === undefined && isEmptyProfileUpdate(update)) return;
    setIsSubmitting(true);
    try {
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
      avatar.upload();
      header.upload();
      if (!isEmptyProfileUpdate(update)) setMe(await updateProfile(update));
      if (syncForm === undefined || prepared === undefined) {
        finish(t('profileSettings.saved'));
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
        failImages('');
        setErrorText(
          t('profileSettings.blueskySyncFailed', { reason: ownBlueskyProfileSaveFailureMessage(error) }),
        );
        return;
      }
      finish(t('profileSettings.savedWithBluesky'));
      onBlueskyProfileSaved?.();
    } catch (error) {
      failImages('');
      setErrorText(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (form: HTMLFormElement) => {
    if (me === undefined) return;
    const update = toProfileUpdate(new FormData(form), { displayName: me.display_name, note: me.source.note });
    setIsTextChanged(!isEmptyProfileUpdate(update));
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
      avatar={avatar}
      header={header}
      onEdit={handleEdit}
      onSubmit={handleSubmit}
      onReset={discard}
    />
  );
};
