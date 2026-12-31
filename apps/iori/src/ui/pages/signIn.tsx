import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  WebAuthnAbortService,
} from '@simplewebauthn/browser';
import { useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import { readSiteName } from '../api/instanceSettings.ts';
import { fetchAuthenticationOptions, signInWithPasskey } from '../api/passkeyClient.ts';
import { Notice } from '../components/Notice.tsx';
import {
  cardClass,
  inputClass,
  labelClass,
  linkClass,
  pageTitleClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
  wideButtonClass,
} from '../components/styles.ts';
import { passkeySignInFailureMessage } from './passkeyUi.ts';

const FALLBACK_ERROR_MESSAGE = '処理に失敗しました';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  invalid_credentials: 'ユーザー名またはパスワードが正しくありません',
  invalid_input: 'ユーザー名とパスワード（16文字以上）を確認してください',
  invalid_recovery_code: 'ユーザー名または復旧コードが正しくありません',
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
  const [usesRecoveryCode, setUsesRecoveryCode] = useState(params.get('error') === 'invalid_recovery_code');

  const autofillRunRef = useRef(0);

  const startAutofill = async () => {
    const run = ++autofillRunRef.current!;
    const isCurrent = () => autofillRunRef.current === run && !manualStartedRef.current;
    if (!(await browserSupportsWebAuthnAutofill()) || !isCurrent()) return;
    try {
      await signInWithPasskeyFlow(next, true, isCurrent);
    } catch (autofillError) {
      const message = passkeySignInFailureMessage(autofillError);
      if (message !== undefined) setPasskeyError(message);
    }
  };

  // 自動入力の認証は、パスワードの欄があるときだけ待つ
  useEffect(() => {
    if (!passkeySupported || usesRecoveryCode) return;
    void startAutofill();
    return () => {
      autofillRunRef.current! += 1;
      WebAuthnAbortService.cancelCeremony();
    };
  }, [usesRecoveryCode]);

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
      if (!usesRecoveryCode) void startAutofill();
    }
  };

  return (
    <section class={`${cardClass} mx-auto w-full max-w-[360px] p-6 md:mt-12`}>
      <p class='mb-1 truncate text-sm text-muted'>{readSiteName(document, window.location.hostname)}</p>
      <h1 class={pageTitleClass}>ログイン</h1>

      {registered && <Notice tone='success' class='mb-4'>登録が完了しました</Notice>}

      {error && <Notice tone='error' class='mb-4'>{error}</Notice>}

      {!usesRecoveryCode && (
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
          <button type='submit' class={`${primaryButtonClass} ${wideButtonClass}`}>ログイン</button>
        </form>
      )}
      {usesRecoveryCode && (
        <form method='post' action='/auth/recovery-sign-in' class='space-y-4'>
          <div>
            <label for='recovery-username' class={labelClass}>ユーザー名</label>
            <input
              id='recovery-username'
              type='text'
              name='username'
              autocomplete='username'
              required
              class={inputClass}
            />
          </div>
          <div>
            <label for='recovery-code' class={labelClass}>復旧コード</label>
            <input
              id='recovery-code'
              type='text'
              name='code'
              autocomplete='off'
              autocapitalize='characters'
              spellcheck={false}
              required
              maxlength={64}
              class={`${inputClass} font-mono`}
            />
          </div>
          <button type='submit' class={`${primaryButtonClass} ${wideButtonClass}`}>復旧コードでログイン</button>
        </form>
      )}
      {passkeySupported && (
        <div class='mt-3 space-y-3'>
          <button
            type='button'
            disabled={isPasskeyBusy}
            onClick={handlePasskeySignIn}
            class={`${secondaryButtonClass} ${wideButtonClass}`}
          >
            パスキーでログイン
          </button>
          {passkeyError && <Notice tone='error'>{passkeyError}</Notice>}
        </div>
      )}
      <p class='mt-4 text-center text-sm'>
        <button type='button' class={textButtonClass} onClick={() => setUsesRecoveryCode(!usesRecoveryCode)}>
          {usesRecoveryCode ? 'パスワードでログイン' : '復旧コードでログイン'}
        </button>
      </p>
      <p class='text-center text-sm'>
        <a href='/sign-up' class={`${linkClass} inline-flex min-h-11 items-center`}>アカウントを登録</a>
      </p>
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<SignInPage />, root);
}
