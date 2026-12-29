import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, startAuthentication } from '@simplewebauthn/browser';
import { useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import { readSiteName } from '../api/instanceSettings.ts';
import { fetchAuthenticationOptions, signInWithPasskey } from '../api/passkeyClient.ts';
import { Notice } from '../components/Notice.tsx';
import { inputClass, labelClass, linkClass, primaryButtonClass, secondaryButtonClass } from '../components/styles.ts';
import { passkeySignInFailureMessage } from './passkeyUi.ts';

const FALLBACK_ERROR_MESSAGE = '処理に失敗しました。もう一度お試しください';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  invalid_credentials: 'ユーザー名またはパスワードが正しくありません',
  invalid_input: '入力内容が正しくありません。ユーザー名とパスワード（16文字以上）を確認してください',
};

const errorMessageFor = (code: string | null): string | undefined => {
  if (code === null) return undefined;
  return Object.hasOwn(ERROR_MESSAGES, code) ? ERROR_MESSAGES[code] : FALLBACK_ERROR_MESSAGE;
};

const signInWithPasskeyFlow = async (next: string, useBrowserAutofill: boolean, shouldContinue: () => boolean) => {
  const optionsJSON = await fetchAuthenticationOptions();
  if (!shouldContinue()) return;
  const response = await startAuthentication({ optionsJSON, useBrowserAutofill });
  const redirectTo = await signInWithPasskey(response, next === '' ? undefined : next);
  window.location.assign(redirectTo);
};

const SignInPage = () => {
  const params = new URLSearchParams(window.location.search);
  const error = errorMessageFor(params.get('error'));
  const next = params.get('next') ?? '';
  const registered = params.get('registered') === '1';
  const passkeySupported = browserSupportsWebAuthn();
  const [passkeyError, setPasskeyError] = useState<string | undefined>(undefined);
  const [isPasskeyBusy, setIsPasskeyBusy] = useState(false);
  const manualStartedRef = useRef(false);

  const startAutofill = async () => {
    if (!(await browserSupportsWebAuthnAutofill())) return;
    try {
      await signInWithPasskeyFlow(next, true, () => !manualStartedRef.current);
    } catch (autofillError) {
      const message = passkeySignInFailureMessage(autofillError);
      if (message !== undefined) setPasskeyError(message);
    }
  };

  useEffect(() => {
    if (passkeySupported) void startAutofill();
  }, []);

  const handlePasskeySignIn = async () => {
    manualStartedRef.current = true;
    setPasskeyError(undefined);
    setIsPasskeyBusy(true);
    try {
      await signInWithPasskeyFlow(next, false, () => true);
    } catch (signInError) {
      setPasskeyError(passkeySignInFailureMessage(signInError));
      manualStartedRef.current = false;
      setIsPasskeyBusy(false);
      void startAutofill();
    }
  };

  return (
    <section class='mx-auto w-full max-w-[360px] py-4 md:rounded-panel md:border md:border-line md:bg-canvas md:p-6'>
      <p class='mb-1 truncate text-sm text-faint'>{readSiteName(document, window.location.hostname)}</p>
      <h1 class='mb-5 text-2xl font-bold tracking-[-0.01em] text-ink'>ログイン</h1>

      {registered && <Notice tone='success' class='mb-4'>登録が完了しました。ログインしてください。</Notice>}

      {error && <Notice tone='error' class='mb-4'>{error}</Notice>}

      <form method='post' action='/auth/sign-in' class='space-y-4'>
        <input type='hidden' name='next' value={next} />
        <div>
          <label for='sign-in-username' class={labelClass}>ユーザー名</label>
          <input
            id='sign-in-username'
            type='text'
            name='username'
            autocomplete='username webauthn'
            required
            class={inputClass}
          />
        </div>
        <div>
          <label for='sign-in-password' class={labelClass}>パスワード</label>
          <input
            id='sign-in-password'
            type='password'
            name='password'
            required
            minlength={16}
            maxlength={255}
            class={inputClass}
          />
        </div>
        <button type='submit' class={`${primaryButtonClass} w-full`}>ログイン</button>
      </form>
      {passkeySupported && (
        <div class='mt-3 space-y-3'>
          <button
            type='button'
            disabled={isPasskeyBusy}
            onClick={handlePasskeySignIn}
            class={`${secondaryButtonClass} w-full`}
          >
            パスキーでログイン
          </button>
          {passkeyError && <Notice tone='error'>{passkeyError}</Notice>}
        </div>
      )}
      <p class='mt-4 text-center text-sm'>
        <a href='/sign-up' class={`${linkClass} inline-flex min-h-11 items-center`}>アカウントを登録</a>
      </p>
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<SignInPage />, root);
}
