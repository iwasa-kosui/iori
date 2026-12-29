import { startRegistration } from '@simplewebauthn/browser';
import { useEffect, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import {
  deletePasskeyCredential,
  fetchPasskeyCredentials,
  fetchRegistrationOptions,
  isPasskeyApiError,
  type PasskeyCredential,
  registerPasskey,
} from '../api/passkeyClient.ts';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import {
  dangerTextButtonClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
import {
  formatPasskeyLastUsedAt,
  formatPasskeyTimestamp,
  PASSKEY_DELETE_FAILED_MESSAGE,
  PASSKEY_LOAD_FAILED_MESSAGE,
  passkeyRegistrationFailureMessage,
} from './passkeyUi.ts';

const redirectToSignIn = () => {
  window.location.href = '/sign-in';
};

const SettingsPasskeysPage = () => {
  const [credentials, setCredentials] = useState<readonly PasskeyCredential[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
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

  const handleRegister = async (event: Event) => {
    event.preventDefault();
    if (isRegistering) return;
    setIsRegistering(true);
    setRegisterError('');
    try {
      const optionsJSON = await fetchRegistrationOptions(password);
      const response = await startRegistration({ optionsJSON });
      const trimmedName = name.trim();
      await registerPasskey(response, trimmedName === '' ? undefined : trimmedName);
      setPassword('');
      setName('');
      await loadCredentials();
    } catch (error) {
      setRegisterError(passkeyRegistrationFailureMessage(error) ?? '');
    } finally {
      setIsRegistering(false);
    }
  };

  const handleDelete = async (credentialId: string) => {
    setDeletingId(credentialId);
    setDeleteError('');
    try {
      await deletePasskeyCredential(credentialId);
      setPendingDeleteId(null);
      await loadCredentials();
    } catch (error) {
      if (isPasskeyApiError(error) && error.status === 404) {
        setPendingDeleteId(null);
        await loadCredentials();
      } else {
        setDeleteError(PASSKEY_DELETE_FAILED_MESSAGE);
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section class='mb-8'>
      <h1 class='border-b border-line pb-3 text-xl font-bold text-ink'>パスキー</h1>

      {loadError !== '' && <Notice tone='error' class='py-4'>{loadError}</Notice>}
      {loadError === '' && credentials === null && <Loading />}
      {credentials !== null && credentials.length === 0 && <EmptyText>登録済みのパスキーはありません</EmptyText>}
      {credentials !== null && credentials.length > 0 && (
        <ul>
          {credentials.map((credential) => (
            <li
              key={credential.credentialId}
              class='flex flex-wrap items-center justify-between gap-x-4 border-b border-line py-3'
            >
              <div class='min-w-0'>
                <p class='break-words font-medium text-ink'>{credential.name}</p>
                <p class={hintClass}>作成日時: {formatPasskeyTimestamp(credential.createdAt)}</p>
                <p class={hintClass}>最終使用日時: {formatPasskeyLastUsedAt(credential.lastUsedAt)}</p>
              </div>
              <div class='ml-auto flex flex-shrink-0 gap-4'>
                {pendingDeleteId === credential.credentialId
                  ? (
                    <>
                      <button
                        type='button'
                        class={textButtonClass}
                        disabled={deletingId === credential.credentialId}
                        onClick={() => setPendingDeleteId(null)}
                      >
                        キャンセル
                      </button>
                      <button
                        type='button'
                        class={dangerTextButtonClass}
                        disabled={deletingId === credential.credentialId}
                        onClick={() => handleDelete(credential.credentialId)}
                      >
                        本当に削除する
                      </button>
                    </>
                  )
                  : (
                    <button
                      type='button'
                      class={dangerTextButtonClass}
                      onClick={() => {
                        setDeleteError('');
                        setPendingDeleteId(credential.credentialId);
                      }}
                    >
                      削除
                    </button>
                  )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {deleteError !== '' && <Notice tone='error' class='py-3'>{deleteError}</Notice>}

      <form class='space-y-4 py-6' onSubmit={handleRegister}>
        <h2 class='text-base font-bold text-ink'>パスキーを追加</h2>
        <div>
          <label class={labelClass} for='passkey-password'>パスワード</label>
          <input
            id='passkey-password'
            type='password'
            name='password'
            autocomplete='current-password'
            required
            maxlength={255}
            value={password}
            onInput={(event: Event) => setPassword((event.target as HTMLInputElement).value)}
            class={inputClass}
          />
        </div>
        <div>
          <label class={labelClass} for='passkey-name'>名前（任意）</label>
          <input
            id='passkey-name'
            type='text'
            name='name'
            autocomplete='off'
            value={name}
            onInput={(event: Event) => setName((event.target as HTMLInputElement).value)}
            class={inputClass}
          />
        </div>
        {registerError !== '' && <Notice tone='error'>{registerError}</Notice>}
        <button type='submit' class={primaryButtonClass} disabled={isRegistering}>
          パスキーを追加
        </button>
      </form>
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<SettingsPasskeysPage />, root);
}
