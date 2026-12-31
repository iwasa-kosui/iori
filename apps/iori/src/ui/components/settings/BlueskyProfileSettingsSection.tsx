import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import { UploadImage } from '../../../domain/image/uploadImage.ts';
import {
  fetchOwnBlueskyProfile,
  isBlueskyProfileConflictError,
  type OwnBlueskyProfile,
  ownBlueskyProfileSaveFailureMessage,
  updateOwnBlueskyProfile,
} from '../../api/blueskyProfileClient.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import {
  BLUESKY_DESCRIPTION_MAX_GRAPHEMES,
  BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES,
  type BlueskyProfileEditState,
  blueskyProfileImageProblem,
  buildBlueskyProfileFormData,
  countGraphemes,
  editStateAfterSave,
  editStateOfLoaded,
  isBlueskyProfileChanged,
  isWithinGraphemeLimit,
} from '../blueskyProfileEdit.ts';
import { downscaleImageForUpload } from '../imageDownscale.ts';
import { Loading, Notice } from '../Notice.tsx';
import { SaveBar } from '../SaveBar.tsx';
import { cardClass, inputClass, secondaryButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { isImageSlotChanged, selectedFileOf } from '../upload/imageSlot.ts';
import { ProfileImagesEditor } from '../upload/ProfileImagesEditor.tsx';
import { type PreparedImage, useImageSlot } from '../upload/useImageSlot.ts';
import { focusTitleIfLost } from './focus.ts';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

const ID_PREFIX = 'bluesky-profile';
const IMAGE_ACCEPT = 'image/jpeg,image/png';

const Counter = ({ text, max }: Readonly<{ text: string; max: number }>) => (
  <span class={`text-sm ${isWithinGraphemeLimit(text, max) ? 'text-muted' : 'text-danger'}`}>
    {countGraphemes(text)} / {max}
  </span>
);

// Bluesky は 1MB までの JPEG か PNG しか受け付けないので、選んだ時点で縮めて確かめる
const prepareBlueskyImage = (label: string) => async (file: File): Promise<PreparedImage> => {
  const resized = await downscaleImageForUpload(file);
  const problem = blueskyProfileImageProblem(resized, label);
  if (problem !== undefined) return { problem };
  const content = UploadImage.validate(new Uint8Array(await resized.arrayBuffer()));
  return content.ok ? { file: resized } : { problem: `${label}のファイルを読み込めませんでした` };
};
const prepareBlueskyAvatar = prepareBlueskyImage('アバター');
const prepareBlueskyBanner = prepareBlueskyImage('バナー');

type Props = Readonly<{
  /** Fediverse のタブから Bluesky へ反映するたびに増える */
  revision: number;
}>;

export const BlueskyProfileSettingsEditor = ({ revision }: Props) => {
  const t = readTranslator(document);
  const [edit, setEdit] = useState<BlueskyProfileEditState<OwnBlueskyProfile> | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [isConflict, setIsConflict] = useState(false);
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
  const isPreparing = avatar.slot.intake.kind === 'preparing' || banner.slot.intake.kind === 'preparing';
  useUnsavedWarning(isChanged);
  const isChangedRef = useRef(isChanged);
  isChangedRef.current = isChanged;
  const localImageUrls = useRef<string[]>([]);
  useEffect(() => () => localImageUrls.current!.forEach((url) => URL.revokeObjectURL(url)), []);

  /** 取り直せないときに画面へ出す、送った画像。変えていなければ持たない */
  const sentImage = (name: 'avatar' | 'banner', slot: typeof avatar.slot) => {
    if (slot.draft.kind === 'removal') return { [name]: null };
    const file = selectedFileOf(slot);
    if (file === undefined) return {};
    const url = URL.createObjectURL(file);
    localImageUrls.current!.push(url);
    return { [name]: url };
  };

  const setFormValue = (patch: Partial<BlueskyProfileEditState<OwnBlueskyProfile>['form']>) =>
    setEdit((prev) => prev === undefined ? prev : { ...prev, form: { ...prev.form, ...patch } });

  const load = useCallback(async () => {
    setEdit(editStateOfLoaded(await fetchOwnBlueskyProfile()));
    setLoadFailed(false);
    setIsConflict(false);
    setErrorText(undefined);
  }, []);

  const reload = useCallback(() => {
    setLoadFailed(false);
    load().then(focusTitleIfLost, (error) => {
      console.error('Failed to load the Bluesky profile:', error);
      setLoadFailed(true);
    });
  }, [load]);

  useEffect(() => {
    // 未保存の入力は消さない。古い内容のまま保存すると、競合として読み込み直しを案内する
    if (isChangedRef.current) return;
    load().catch((error) => {
      console.error('Failed to load the Bluesky profile:', error);
      setLoadFailed(true);
    });
  }, [load, revision]);

  const discard = () => {
    setEdit((prev) => prev === undefined ? prev : editStateOfLoaded(prev.profile));
    setErrorText(undefined);
    avatar.reset();
    banner.reset();
    focusTitleIfLost();
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isSubmitting || isPreparing || profile === undefined || !isChanged) return;
    setErrorText(undefined);
    setIsConflict(false);
    setIsSubmitting(true);
    try {
      const saved = await updateOwnBlueskyProfile(buildBlueskyProfileFormData({
        displayName,
        description,
        avatar: selectedFileOf(avatar.slot),
        banner: selectedFileOf(banner.slot),
        removeAvatar: avatar.slot.draft.kind === 'removal',
        removeBanner: banner.slot.draft.kind === 'removal',
        swapCid: profile.cid,
      }));
      const refetched = await fetchOwnBlueskyProfile().catch((error) => {
        console.error('Failed to reload the Bluesky profile:', error);
        return undefined;
      });
      const sent = refetched === undefined
        ? { displayName, description, ...sentImage('avatar', avatar.slot), ...sentImage('banner', banner.slot) }
        : { displayName, description };
      setEdit((prev) => prev === undefined ? prev : editStateAfterSave(prev, saved, refetched, sent));
      avatar.reset();
      banner.reset();
      showToast(t('common.saved'));
      notifySettingsChanged();
      focusTitleIfLost();
    } catch (error) {
      setErrorText(ownBlueskyProfileSaveFailureMessage(error));
      setIsConflict(isBlueskyProfileConflictError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (profile === undefined) {
    return (
      <section class={`${cardClass} space-y-3 py-3 ${rowPaddingClass}`}>
        {loadFailed
          ? (
            <>
              <Notice tone='error'>{t('blueskyProfileSettings.loadFailed')}</Notice>
              <button type='button' class={secondaryButtonClass} onClick={reload}>
                {t('blueskyProfileSettings.retry')}
              </button>
            </>
          )
          : <Loading />}
      </section>
    );
  }

  return (
    <section class={`${cardClass} overflow-hidden pb-3`}>
      <form onSubmit={handleSubmit}>
        <ProfileImagesEditor
          isSaving={isSubmitting}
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
        <div class='pt-2' />
        <SettingRow
          label={t('blueskyProfileSettings.displayName')}
          htmlFor={`${ID_PREFIX}-display-name`}
          aside={<Counter text={displayName} max={BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES} />}
          wide
        >
          <input
            id={`${ID_PREFIX}-display-name`}
            type='text'
            value={displayName}
            onInput={(e: Event) => setFormValue({ displayName: (e.currentTarget as HTMLInputElement).value })}
            class={inputClass}
          />
        </SettingRow>
        <SettingRow
          label={t('blueskyProfileSettings.description')}
          htmlFor={`${ID_PREFIX}-description`}
          aside={<Counter text={description} max={BLUESKY_DESCRIPTION_MAX_GRAPHEMES} />}
          stacked
        >
          <textarea
            id={`${ID_PREFIX}-description`}
            value={description}
            rows={4}
            onInput={(e: Event) => setFormValue({ description: (e.currentTarget as HTMLTextAreaElement).value })}
            class={inputClass}
          />
        </SettingRow>
        {errorText !== undefined && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{errorText}</Notice>}
        {isConflict && (
          <div class={`py-2 ${rowPaddingClass}`}>
            <button type='button' class={secondaryButtonClass} onClick={reload}>
              {t('blueskyProfileSettings.reloadAfterConflict')}
            </button>
          </div>
        )}
        {isChanged && (
          <SaveBar
            onReset={discard}
            isSaving={isSubmitting}
            disabled={isPreparing
              || !isWithinGraphemeLimit(displayName, BLUESKY_DISPLAY_NAME_MAX_GRAPHEMES)
              || !isWithinGraphemeLimit(description, BLUESKY_DESCRIPTION_MAX_GRAPHEMES)}
          />
        )}
      </form>
    </section>
  );
};
