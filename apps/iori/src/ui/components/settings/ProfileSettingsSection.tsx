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
import { writeMeCache } from '../../api/pageCache.ts';
import { profileHeaderUrl } from '../../api/profileHeader.ts';
import { applySidebarAccount } from '../../api/sidebarAccount.ts';
import { leaveForSignIn } from '../../router/shownData.ts';
import {
  BLUESKY_DESCRIPTION_MAX_GRAPHEMES,
  BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES,
  blueskyProfileImageProblem,
  buildBlueskyProfileFormData,
  countGraphemes,
  isWithinGraphemeLimit,
} from '../blueskyProfileEdit.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { Loading, Notice } from '../Notice.tsx';
import {
  blueskySyncTextProblem,
  type ProfileSyncForm,
  readProfileSyncForm,
  toBlueskyProfileSubmission,
} from '../profileBlueskySync.ts';
import { isEmptyProfileUpdate, profileImageProblem, toProfileUpdate } from '../profileUpdate.ts';
import { SaveBar } from '../SaveBar.tsx';
import { cardClass, inputClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { isImageSlotChanged, withImageSlots } from '../upload/imageSlot.ts';
import { ProfileImagesEditor } from '../upload/ProfileImagesEditor.tsx';
import { type PreparedImage, useImageSlot } from '../upload/useImageSlot.ts';
import { BlueskySyncChoice } from './blueskySyncChoice.ts';
import { focusTitleIfLost } from './focus.ts';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';
import { TextDrafts } from './textDrafts.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

type TextField = 'displayName' | 'note';

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';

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

/** Bluesky にも反映するときだけ、Bluesky の文字数の上限を示す */
const Counter = ({ text, max }: Readonly<{ text: string; max: number }>) => (
  <span class={`text-sm ${isWithinGraphemeLimit(text, max) ? 'text-muted' : 'text-danger'}`}>
    {countGraphemes(text)} / {max}
  </span>
);

type Props = Readonly<{
  blueskyConnected: boolean;
  onBlueskySynced: () => void;
}>;

export const ProfileSettingsSection = ({ blueskyConnected, onBlueskySynced }: Props) => {
  const t = readTranslator(document);
  const [me, setMe] = useState<CredentialAccount | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [drafts, setDrafts] = useState<TextDrafts<TextField>>(TextDrafts.empty);
  const [sync, setSync] = useState<BlueskySyncChoice>(BlueskySyncChoice.off);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sending, setSending] = useState<Readonly<Record<TextField, string>> | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const avatar = useImageSlot(prepareAvatar);
  const header = useImageSlot(prepareHeader);

  const savedTexts = me === undefined ? {} : { displayName: me.display_name, note: me.source.note };
  const isChanged = !TextDrafts.isEmpty(TextDrafts.unsaved(drafts, savedTexts, sending))
    || isImageSlotChanged(avatar.slot) || isImageSlotChanged(header.slot);
  const isPreparing = avatar.slot.intake.kind === 'preparing' || header.slot.intake.kind === 'preparing';
  useUnsavedWarning(isChanged);

  useEffect(() => {
    fetchVerifyCredentials().then(setMe, (error) => {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  if (me === undefined) {
    return (
      <section id='profile' class={`${cardClass} px-5 py-3`}>
        {loadFailed ? <Notice tone='error'>{t('profileSettings.loadFailed')}</Notice> : <Loading />}
      </section>
    );
  }

  const displayName = drafts.displayName ?? me.display_name;
  const note = drafts.note ?? me.source.note;

  const edit = (field: TextField, saved: string, value: string) =>
    setDrafts((current) => TextDrafts.edit(current, field, saved, value, sending));

  const discard = () => {
    setDrafts(TextDrafts.empty());
    setSync(BlueskySyncChoice.discard);
    setErrorText(undefined);
    avatar.reset();
    header.reset();
    focusTitleIfLost();
  };

  const finish = (sent: Readonly<Record<TextField, string>>, message: string) => {
    setDrafts((current) => TextDrafts.settle(current, sent));
    avatar.reset();
    header.reset();
    showToast(message);
    notifySettingsChanged();
    focusTitleIfLost();
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isSubmitting || isPreparing) return;
    setErrorText(undefined);
    const sent = { displayName, note };
    const fields = new FormData();
    fields.set('display_name', displayName);
    fields.set('note', note);
    const form = withImageSlots(fields, { avatar: avatar.slot, header: header.slot });
    const update = toProfileUpdate(form, { displayName: me.display_name, note: me.source.note });
    const syncForm = blueskyConnected && sync.kind === 'on' ? readProfileSyncForm(form) : undefined;
    if (syncForm === undefined && isEmptyProfileUpdate(update)) return;
    setIsSubmitting(true);
    setSending(sent);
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
      if (!isEmptyProfileUpdate(update)) {
        const account = await updateProfile(update);
        setMe(account);
        // サイドバーは画面の外にあるので、保存した内容をここで反映する
        writeMeCache(account);
        applySidebarAccount(document, account);
      }
      if (syncForm === undefined || prepared === undefined) {
        finish(sent, t('common.saved'));
        return;
      }
      try {
        const current = await fetchOwnBlueskyProfile();
        await updateOwnBlueskyProfile(
          buildBlueskyProfileFormData(toBlueskyProfileSubmission(syncForm, prepared.images, current.cid)),
        );
      } catch (error) {
        console.error('Failed to save the Bluesky profile:', error);
        // 選んだ画像と反映の選択を残して、もう一度保存を押せばやり直せるようにする
        setSync(BlueskySyncChoice.toggle(true));
        setErrorText(
          t('profileSettings.blueskySyncFailed', { reason: ownBlueskyProfileSaveFailureMessage(error) }),
        );
        return;
      }
      setSync(BlueskySyncChoice.synced);
      onBlueskySynced();
      finish(sent, t('profileSettings.savedWithBluesky'));
    } catch (error) {
      console.error('Failed to save the profile:', error);
      // 送信中に保存済みの値へ戻した項目は、失敗したら変更ではなくなる
      setDrafts((current) =>
        TextDrafts.unsaved(current, { displayName: me.display_name, note: me.source.note }, undefined)
      );
      setErrorText('プロフィールを保存できませんでした。もう一度保存してください');
    } finally {
      setIsSubmitting(false);
      setSending(undefined);
    }
  };

  const showsCounter = blueskyConnected && sync.kind === 'on';

  return (
    <section id='profile' class={`${cardClass} overflow-hidden pb-3`}>
      <form onSubmit={handleSubmit}>
        <ProfileImagesEditor
          isSaving={isSubmitting}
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
        <div class='pt-2'>
          <SettingRow
            label='表示名'
            htmlFor='settings-profile-display-name'
            aside={showsCounter && <Counter text={displayName} max={BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES} />}
            wide
          >
            <input
              id='settings-profile-display-name'
              type='text'
              value={displayName}
              onInput={(e: Event) => edit('displayName', me.display_name, (e.target as HTMLInputElement).value)}
              class={inputClass}
            />
          </SettingRow>
          <SettingRow
            label='自己紹介'
            htmlFor='settings-profile-note'
            aside={showsCounter && <Counter text={note} max={BLUESKY_DESCRIPTION_MAX_GRAPHEMES} />}
            stacked
          >
            <textarea
              id='settings-profile-note'
              value={note}
              rows={4}
              onInput={(e: Event) => edit('note', me.source.note, (e.target as HTMLTextAreaElement).value)}
              class={inputClass}
            />
          </SettingRow>
          {blueskyConnected && (
            <SettingRow label={t('profileSettings.blueskySync')} htmlFor='settings-profile-bluesky' inline>
              <input
                id='settings-profile-bluesky'
                type='checkbox'
                role='switch'
                checked={sync.kind === 'on'}
                onChange={(e: Event) =>
                  setSync(BlueskySyncChoice.toggle((e.currentTarget as HTMLInputElement).checked))}
              />
            </SettingRow>
          )}
        </div>
        {errorText !== undefined && <Notice tone='error' class={`pt-2 ${rowPaddingClass}`}>{errorText}</Notice>}
        {(isChanged || (blueskyConnected && BlueskySyncChoice.needsSave(sync))) && (
          <SaveBar onReset={discard} isSaving={isSubmitting} disabled={isPreparing} />
        )}
      </form>
    </section>
  );
};
