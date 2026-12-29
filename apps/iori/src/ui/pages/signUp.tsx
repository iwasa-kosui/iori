import { render } from 'hono/jsx/dom';

import { createTranslator } from '../../i18n/translator.ts';
import { readSiteName } from '../api/instanceSettings.ts';
import { Notice } from '../components/Notice.tsx';
import { hintClass, inputClass, labelClass, linkClass, primaryButtonClass } from '../components/styles.ts';

const t = createTranslator('ja');

const FALLBACK_ERROR_MESSAGE = '処理に失敗しました。もう一度お試しください';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  invalid_input: '入力内容が正しくありません。ユーザー名とパスワード（16文字以上）を確認してください',
  registration_closed: 'このインスタンスは新しいアカウントの登録を受け付けていません',
  username_taken: 'このユーザー名はすでに使われています',
  invite_invalid: t('signUp.inviteInvalid'),
  failed: FALLBACK_ERROR_MESSAGE,
};

const errorMessageFor = (code: string | null): string | undefined => {
  if (code === null) return undefined;
  return Object.hasOwn(ERROR_MESSAGES, code) ? ERROR_MESSAGES[code] : FALLBACK_ERROR_MESSAGE;
};

const SignUpPage = () => {
  const query = new URLSearchParams(window.location.search);
  const error = errorMessageFor(query.get('error'));
  const invite = query.get('invite');

  return (
    <section class='mx-auto w-full max-w-[360px] py-4 md:rounded-panel md:border md:border-line md:bg-canvas md:p-6'>
      <p class='mb-1 truncate text-sm text-faint'>{readSiteName(document, window.location.hostname)}</p>
      <h1 class='mb-5 text-2xl font-bold tracking-[-0.01em] text-ink'>アカウント登録</h1>

      {error && <Notice tone='error' class='mb-4'>{error}</Notice>}

      <form method='post' action='/auth/sign-up' class='space-y-4'>
        {invite && <input type='hidden' name='invite' value={invite} />}
        <div>
          <label for='sign-up-username' class={labelClass}>ユーザー名</label>
          <input
            id='sign-up-username'
            type='text'
            name='username'
            autocomplete='username'
            required
            class={inputClass}
          />
        </div>
        <div>
          <label for='sign-up-password' class={labelClass}>パスワード</label>
          <input
            id='sign-up-password'
            type='password'
            name='password'
            autocomplete='new-password'
            aria-describedby='sign-up-password-hint'
            required
            minlength={16}
            maxlength={255}
            class={inputClass}
          />
          <p id='sign-up-password-hint' class={`${hintClass} mt-1`}>16文字以上</p>
        </div>
        {!invite && (
          <div>
            <label for='sign-up-invite' class={labelClass}>{t('signUp.inviteCodeLabel')}</label>
            <input
              id='sign-up-invite'
              type='text'
              name='invite'
              maxlength={128}
              autocomplete='off'
              class={inputClass}
            />
          </div>
        )}
        <button type='submit' class={`${primaryButtonClass} w-full`}>登録</button>
      </form>
      <p class='mt-4 text-center text-sm'>
        <a href='/sign-in' class={`${linkClass} inline-flex min-h-11 items-center`}>ログイン</a>
      </p>
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<SignUpPage />, root);
}
