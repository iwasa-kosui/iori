import { startRegistration } from '@simplewebauthn/browser';
import { useEffect, useRef, useState } from 'hono/jsx';

import { performPasskeyCeremony } from '../../api/passkeyCeremony.ts';
import {
  deletePasskeyCredential,
  fetchPasskeyCredentials,
  fetchRegistrationOptions,
  isPasskeyApiError,
  type PasskeyCredential,
  registerPasskey,
  type RegistrationProofBody,
} from '../../api/passkeyClient.ts';
import { proveWithPasskey, type SignInMethods } from '../../api/passwordClient.ts';
import {
  formatPasskeyLastUsedAt,
  formatPasskeyTimestamp,
  PASSKEY_DELETE_FAILED_MESSAGE,
  PASSKEY_LAST_ONE_MESSAGE,
  PASSKEY_LOAD_FAILED_MESSAGE,
  passkeyRegistrationFailureMessage,
  recoveredMessage,
  RESULT_UNKNOWN_MESSAGE,
  withRecoverySignInGuide,
} from '../../pages/passkeyUi.ts';
import { leaveForSignIn } from '../../router/shownData.ts';
import { Loading, Notice } from '../Notice.tsx';
import { dangerButtonClass, inputClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { focusTitleIfLost } from './focus.ts';
import { rowPaddingClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import type { SignInMethodsState } from './useSignInMethods.ts';

const redirectToSignIn = () => {
  leaveForSignIn();
};

const valueOf = (event: Event): string => (event.target as HTMLInputElement).value;

type AddPasskeyFormProps = Readonly<{
  proof: SignInMethods['registrationProof'];
  recoverySignIn: SignInMethods['recoverySignIn'];
  findRegistered: (credentialId: string) => Promise<'registered' | 'notRegistered' | 'unknown'>;
  onAdded: () => void;
  onCancel: () => void;
  onRecoveryExpired: () => void;
}>;

const proofBody = async (
  proof: SignInMethods['registrationProof'],
  password: string,
): Promise<RegistrationProofBody> => {
  switch (proof) {
    case 'password':
      return { password };
    case 'passkey':
      return { passkey: await proveWithPasskey('addPasskey') };
    case 'recovery':
      return { recovery: true };
  }
};

const PREPARE_LABELS: Readonly<Record<SignInMethods['registrationProof'], string>> = {
  password: '本人確認',
  passkey: 'パスキーで本人確認',
  recovery: '登録の準備',
};

type RegistrationOptions = Awaited<ReturnType<typeof fetchRegistrationOptions>>;

// Safari はユーザー操作から時間が経つと WebAuthn を拒むので、本人確認と登録を別の押下にする
export const AddPasskeyForm = (
  { proof, recoverySignIn, findRegistered, onAdded, onCancel, onRecoveryExpired }: AddPasskeyFormProps,
) => {
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [options, setOptions] = useState<RegistrationOptions | undefined>(undefined);
  const [isRegistering, setIsRegistering] = useState(false);
  const [errorText, setErrorText] = useState('');
  const passwordInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);

  const prepare = async () => {
    setIsRegistering(true);
    setErrorText('');
    try {
      setOptions(await fetchRegistrationOptions(await proofBody(proof, password)));
    } catch (error) {
      setErrorText(withRecoverySignInGuide(passkeyRegistrationFailureMessage(error), error, recoverySignIn) ?? '');
      if (proof === 'recovery') onRecoveryExpired();
    } finally {
      setIsRegistering(false);
    }
  };

  const register = async (optionsJSON: RegistrationOptions) => {
    setIsRegistering(true);
    setErrorText('');
    try {
      const response = await performPasskeyCeremony(() => startRegistration({ optionsJSON }));
      const trimmedName = name.trim();
      try {
        await registerPasskey(response, trimmedName === '' ? undefined : trimmedName);
        onAdded();
      } catch (error) {
        // 使用済みのチャレンジでもう一度登録すると、保存済みのパスキーが端末側で上書きされる
        setOptions(undefined);
        const found = await findRegistered(response.id);
        if (found === 'registered') {
          onAdded();
          return;
        }
        const failure = passkeyRegistrationFailureMessage(error) ?? '';
        setErrorText(found === 'unknown' ? RESULT_UNKNOWN_MESSAGE : failure);
      }
    } catch (error) {
      setErrorText(passkeyRegistrationFailureMessage(error) ?? '');
    } finally {
      setIsRegistering(false);
    }
  };

  useEffect(() => (passwordInput.current ?? nameInput.current)?.focus(), []);

  useEffect(() => {
    if (proof === 'recovery') void prepare();
  }, []);

  useEffect(() => {
    if (options !== undefined && proof !== 'recovery') submitButton.current?.focus();
  }, [options]);

  const handleSubmit = (event: Event) => {
    event.preventDefault();
    if (isRegistering) return;
    void (options === undefined ? prepare() : register(options));
  };

  return (
    <form onSubmit={handleSubmit}>
      {proof === 'password' && options === undefined && (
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
      )}
      <SettingRow label='名前（任意）' htmlFor='passkey-name' wide>
        <input
          ref={nameInput}
          id='passkey-name'
          type='text'
          name='name'
          autocomplete='off'
          value={name}
          onInput={(event: Event) => setName(valueOf(event))}
          class={inputClass}
        />
      </SettingRow>
      {proof !== 'recovery' && options !== undefined && (
        <Notice tone='success' class={rowPaddingClass}>本人確認が完了しました</Notice>
      )}
      {errorText !== '' && <Notice tone='error' class={rowPaddingClass}>{errorText}</Notice>}
      <div class={sectionActionClass}>
        <button type='button' class={textButtonClass} onClick={onCancel}>キャンセル</button>
        <button ref={submitButton} type='submit' class={primaryButtonClass} disabled={isRegistering}>
          {options === undefined ? PREPARE_LABELS[proof] : 'パスキーを登録'}
        </button>
      </div>
    </form>
  );
};

export const PasskeySettingsSection = ({ state }: Readonly<{ state: SignInMethodsState }>) => {
  const { methods, reload } = state;
  const lastOneLocked = methods?.passkeyDeletion === 'lastPasskey';
  const [credentials, setCredentials] = useState<readonly PasskeyCredential[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [confirming, setConfirming] = useState<PasskeyCredential | undefined>(undefined);
  const [deletingId, setDeletingId] = useState<string | undefined>(undefined);
  const [deleteError, setDeleteError] = useState('');

  const loadCredentials = async () => {
    try {
      const fetched = await fetchPasskeyCredentials();
      setCredentials(fetched);
      setLoadError('');
      return fetched;
    } catch (error) {
      if (isPasskeyApiError(error) && error.status === 401) {
        redirectToSignIn();
        return undefined;
      }
      setLoadError(PASSKEY_LOAD_FAILED_MESSAGE);
      return undefined;
    }
  };

  const findRegistered = async (credentialId: string) => {
    const [latest] = await Promise.all([loadCredentials(), reload()]);
    if (latest === undefined) return 'unknown';
    return latest.some((credential) => credential.credentialId === credentialId) ? 'registered' : 'notRegistered';
  };

  useEffect(() => {
    void loadCredentials();
  }, [methods]);

  const recovering = methods?.registrationProof === 'recovery';

  useEffect(() => {
    if (recovering) setIsAdding(true);
  }, [recovering]);

  const handleDelete = async (credentialId: string) => {
    setDeletingId(credentialId);
    setDeleteError('');
    try {
      await deletePasskeyCredential(credentialId);
      showToast('パスキーを削除しました');
    } catch (error) {
      if (isPasskeyApiError(error) && error.code === 'last_passkey') {
        setDeleteError(PASSKEY_LAST_ONE_MESSAGE);
      } else if (!(isPasskeyApiError(error) && error.status === 404)) {
        setDeleteError(PASSKEY_DELETE_FAILED_MESSAGE);
      }
    }
    await Promise.all([loadCredentials(), reload()]);
    setDeletingId(undefined);
    focusTitleIfLost();
  };

  return (
    <SettingsSection id='passkeys' title='パスキー'>
      {loadError !== '' && <Notice tone='error' class={`py-3 ${rowPaddingClass}`}>{loadError}</Notice>}
      {loadError === '' && credentials === null && <Loading />}
      {recovering && (
        <Notice tone='success' class={`py-2 ${rowPaddingClass}`}>
          {recoveredMessage(methods.remainingRecoveryCodes)}
        </Notice>
      )}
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
                  disabled={lastOneLocked || deletingId === credential.credentialId}
                  onClick={() => setConfirming(credential)}
                >
                  削除
                </button>
              </SettingRow>
            </li>
          ))}
        </ul>
      )}
      {lastOneLocked && <p class={`py-2 text-sm text-muted ${rowPaddingClass}`}>{PASSKEY_LAST_ONE_MESSAGE}</p>}
      {deleteError !== '' && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{deleteError}</Notice>}
      {!isAdding && (
        <div class={`flex min-h-14 items-center justify-between gap-4 py-[9px] ${rowPaddingClass}`}>
          <p class='text-sm text-muted'>{credentials?.length === 0 && '登録済みのパスキーはありません'}</p>
          <button
            type='button'
            class={secondaryButtonClass}
            aria-label='パスキーを追加'
            disabled={methods === undefined}
            onClick={() => setIsAdding(true)}
          >
            追加
          </button>
        </div>
      )}
      {isAdding && methods !== undefined && (
        <AddPasskeyForm
          proof={methods.registrationProof}
          recoverySignIn={methods.recoverySignIn}
          findRegistered={findRegistered}
          onRecoveryExpired={() => void reload()}
          onAdded={async () => {
            setIsAdding(false);
            showToast('パスキーを追加しました');
            await Promise.all([loadCredentials(), reload()]);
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
