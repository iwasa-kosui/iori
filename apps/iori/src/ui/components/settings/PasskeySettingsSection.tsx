import { startRegistration } from '@simplewebauthn/browser';
import { useEffect, useRef, useState } from 'hono/jsx';

import {
  deletePasskeyCredential,
  fetchPasskeyCredentials,
  fetchRegistrationOptions,
  isPasskeyApiError,
  type PasskeyCredential,
  registerPasskey,
} from '../../api/passkeyClient.ts';
import {
  formatPasskeyLastUsedAt,
  formatPasskeyTimestamp,
  PASSKEY_DELETE_FAILED_MESSAGE,
  PASSKEY_LOAD_FAILED_MESSAGE,
  passkeyRegistrationFailureMessage,
} from '../../pages/passkeyUi.ts';
import { Loading, Notice } from '../Notice.tsx';
import { dangerButtonClass, inputClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { focusTitleIfLost } from './focus.ts';
import { rowPaddingClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

const redirectToSignIn = () => {
  window.location.href = '/sign-in';
};

const valueOf = (event: Event): string => (event.target as HTMLInputElement).value;

const AddPasskeyForm = ({ onAdded, onCancel }: Readonly<{ onAdded: () => void; onCancel: () => void }>) => {
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [errorText, setErrorText] = useState('');
  const passwordInput = useRef<HTMLInputElement>(null);

  useEffect(() => passwordInput.current?.focus(), []);

  const handleRegister = async (event: Event) => {
    event.preventDefault();
    if (isRegistering) return;
    setIsRegistering(true);
    setErrorText('');
    try {
      const optionsJSON = await fetchRegistrationOptions(password);
      const response = await startRegistration({ optionsJSON });
      const trimmedName = name.trim();
      await registerPasskey(response, trimmedName === '' ? undefined : trimmedName);
      onAdded();
    } catch (error) {
      setErrorText(passkeyRegistrationFailureMessage(error) ?? '');
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <form onSubmit={handleRegister}>
      <SettingRow label='パスワード' htmlFor='passkey-password' wide>
        <input
          ref={passwordInput}
          id='passkey-password'
          type='password'
          name='password'
          autocomplete='current-password'
          required
          maxlength={255}
          value={password}
          onInput={(event: Event) => setPassword(valueOf(event))}
          class={inputClass}
        />
      </SettingRow>
      <SettingRow label='名前（任意）' htmlFor='passkey-name' wide>
        <input
          id='passkey-name'
          type='text'
          name='name'
          autocomplete='off'
          value={name}
          onInput={(event: Event) => setName(valueOf(event))}
          class={inputClass}
        />
      </SettingRow>
      {errorText !== '' && <Notice tone='error' class={rowPaddingClass}>{errorText}</Notice>}
      <div class={sectionActionClass}>
        <button type='button' class={textButtonClass} onClick={onCancel}>キャンセル</button>
        <button type='submit' class={primaryButtonClass} disabled={isRegistering}>パスキーを追加</button>
      </div>
    </form>
  );
};

export const PasskeySettingsSection = () => {
  const [credentials, setCredentials] = useState<readonly PasskeyCredential[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [confirming, setConfirming] = useState<PasskeyCredential | undefined>(undefined);
  const [deletingId, setDeletingId] = useState<string | undefined>(undefined);
  const [deleteError, setDeleteError] = useState('');

  const loadCredentials = async () => {
    try {
      setCredentials(await fetchPasskeyCredentials());
      setLoadError('');
    } catch (error) {
      if (isPasskeyApiError(error) && error.status === 401) {
        redirectToSignIn();
        return;
      }
      setLoadError(PASSKEY_LOAD_FAILED_MESSAGE);
    }
  };

  useEffect(() => {
    void loadCredentials();
  }, []);

  const handleDelete = async (credentialId: string) => {
    setDeletingId(credentialId);
    setDeleteError('');
    try {
      await deletePasskeyCredential(credentialId);
      showToast('パスキーを削除しました');
    } catch (error) {
      if (!(isPasskeyApiError(error) && error.status === 404)) {
        setDeleteError(PASSKEY_DELETE_FAILED_MESSAGE);
      }
    }
    await loadCredentials();
    setDeletingId(undefined);
    focusTitleIfLost();
  };

  return (
    <SettingsSection id='passkeys' title='パスキー'>
      {loadError !== '' && <Notice tone='error' class={`py-3 ${rowPaddingClass}`}>{loadError}</Notice>}
      {loadError === '' && credentials === null && <Loading />}
      {credentials !== null && credentials.length > 0 && (
        <ul>
          {credentials.map((credential) => (
            <li key={credential.credentialId}>
              <SettingRow
                label={credential.name}
                hint={
                  <>
                    <span class='block'>作成日時: {formatPasskeyTimestamp(credential.createdAt)}</span>
                    <span class='block'>最終使用日時: {formatPasskeyLastUsedAt(credential.lastUsedAt)}</span>
                  </>
                }
              >
                <button
                  type='button'
                  class={dangerButtonClass}
                  aria-label={`${credential.name}を削除`}
                  disabled={deletingId === credential.credentialId}
                  onClick={() => setConfirming(credential)}
                >
                  削除
                </button>
              </SettingRow>
            </li>
          ))}
        </ul>
      )}
      {deleteError !== '' && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{deleteError}</Notice>}
      {!isAdding && (
        <div class={`flex min-h-14 items-center justify-between gap-4 py-[9px] ${rowPaddingClass}`}>
          <p class='text-sm text-muted'>{credentials?.length === 0 && '登録済みのパスキーはありません'}</p>
          <button
            type='button'
            class={secondaryButtonClass}
            aria-label='パスキーを追加'
            onClick={() => setIsAdding(true)}
          >
            追加
          </button>
        </div>
      )}
      {isAdding && (
        <AddPasskeyForm
          onAdded={async () => {
            setIsAdding(false);
            showToast('パスキーを追加しました');
            await loadCredentials();
            focusTitleIfLost();
          }}
          onCancel={() => {
            setIsAdding(false);
            focusTitleIfLost();
          }}
        />
      )}
      {confirming !== undefined && (
        <ConfirmDialog
          title={`「${confirming.name}」を削除しますか`}
          confirmLabel='削除する'
          tone='danger'
          onConfirm={() => {
            setConfirming(undefined);
            void handleDelete(confirming.credentialId);
          }}
          onCancel={() => setConfirming(undefined)}
        />
      )}
    </SettingsSection>
  );
};
