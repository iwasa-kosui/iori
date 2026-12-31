import { useEffect, useRef, useState } from 'hono/jsx';

import { PasskeyInterruptedError } from '../../api/passkeyCeremony.ts';
import { isPasskeyApiError } from '../../api/passkeyClient.ts';
import {
  confirmRecoveryCodes,
  type IssuedRecoveryCodes,
  proveWithPasskey,
  reissueRecoveryCodes,
  removePassword,
  restorePassword,
  type SignInMethods,
} from '../../api/passwordClient.ts';
import { syncThisDevice } from '../../api/pushResubscribe.ts';
import {
  formatPasskeyTimestamp,
  passwordOperationFailureMessage,
  RESULT_UNKNOWN_MESSAGE,
  withRecoverySignInGuide,
} from '../../pages/passkeyUi.ts';
import { Loading, Notice } from '../Notice.tsx';
import { dangerButtonClass, inputClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { focusTitleIfLost } from './focus.ts';
import { RecoveryCodesPanel } from './RecoveryCodesPanel.tsx';
import { rowPaddingClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import type { SignInMethodsState } from './useSignInMethods.ts';

type NewPasswordFormProps = Readonly<{
  recoverySignIn: SignInMethods['recoverySignIn'];
  onSaved: () => void;
  onCancel: () => void;
}>;

const NewPasswordForm = ({ recoverySignIn, onSaved, onCancel }: NewPasswordFormProps) => {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');
  const passwordInput = useRef<HTMLInputElement>(null);

  useEffect(() => passwordInput.current?.focus(), []);

  const handleSubmit = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorText('');
    try {
      await restorePassword(password, await proveWithPasskey('restorePassword'));
      onSaved();
    } catch (error) {
      const message = passwordOperationFailureMessage(error, 'パスワードを設定できませんでした');
      setErrorText(withRecoverySignInGuide(message, error, recoverySignIn) ?? '');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <SettingRow label='新しいパスワード' htmlFor='new-password' hint='16文字以上' wide>
        <input
          ref={passwordInput}
          id='new-password'
          type='password'
          autocomplete='new-password'
          required
          minlength={16}
          maxlength={255}
          value={password}
          onInput={(event: Event) => setPassword((event.target as HTMLInputElement).value)}
          class={inputClass}
        />
      </SettingRow>
      {errorText !== '' && <Notice tone='error' class={rowPaddingClass}>{errorText}</Notice>}
      <div class={sectionActionClass}>
        <button type='button' class={textButtonClass} onClick={onCancel}>キャンセル</button>
        <button type='submit' class={primaryButtonClass} disabled={busy}>パスキーで確認して設定</button>
      </div>
    </form>
  );
};

type Dialog = 'closed' | 'remove' | 'reissue';

export const PasswordSettingsSection = ({ state }: Readonly<{ state: SignInMethodsState }>) => {
  const { methods, failed, reload } = state;
  const [codes, setCodes] = useState<IssuedRecoveryCodes | undefined>(undefined);
  const [dialog, setDialog] = useState<Dialog>('closed');
  const [isSetting, setIsSetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');

  // サーバーが購読を消した後では、だれが購読した端末かを確認できない
  useEffect(() => {
    syncThisDevice().catch(() => undefined);
  }, []);

  const keepPushSubscription = async () => {
    try {
      await syncThisDevice();
    } catch {
      showToast('この端末のプッシュ通知を登録し直せませんでした', 'error');
    }
  };

  const issue = async (operation: 'remove' | 'reissue') => {
    setDialog('closed');
    setBusy(true);
    setErrorText('');
    let issued: IssuedRecoveryCodes | undefined;
    let responseLost = false;
    try {
      issued = operation === 'remove'
        ? await removePassword(await proveWithPasskey('removePassword'))
        : await reissueRecoveryCodes(await proveWithPasskey('reissueRecoveryCodes'));
      setCodes(issued);
    } catch (error) {
      const refused = operation === 'remove'
        ? 'パスワードを削除できませんでした'
        : '復旧コードを再発行できませんでした';
      // サーバーの応答が無い場合は、実行されたかどうかが分からない
      responseLost = !isPasskeyApiError(error) && !(error instanceof PasskeyInterruptedError);
      const fallback = responseLost
        ? RESULT_UNKNOWN_MESSAGE
        : refused;
      const message = passwordOperationFailureMessage(error, fallback);
      setErrorText(withRecoverySignInGuide(message, error, methods?.recoverySignIn ?? 'unavailable') ?? '');
    }
    const latest = await reload();
    const executedWithoutResponse = operation === 'remove'
      ? latest?.password === 'unset'
      : responseLost && latest?.recoveryCodesConfirmation === 'unconfirmed';
    if (issued !== undefined || executedWithoutResponse) await keepPushSubscription();
    setBusy(false);
  };

  const closeCodes = async (issuedAt: number) => {
    try {
      await confirmRecoveryCodes(issuedAt);
    } catch (error) {
      if (!(isPasskeyApiError(error) && error.code === 'recovery_codes_replaced')) {
        showToast('保存の確認を送信できませんでした', 'error');
        return;
      }
      showToast('この復旧コードは無効になっています', 'error');
    }
    // 先に読み直さないと、閉じた直後に未確認の表示が出る
    await reload();
    setCodes(undefined);
    focusTitleIfLost();
  };

  // 読み込みの失敗はページの先頭に出すので、見出しだけのカードは出さない
  if (failed && methods === undefined) return null;

  return (
    <SettingsSection id='password' title='パスワード'>
      {!failed && methods === undefined && <Loading />}
      {codes !== undefined && (
        <RecoveryCodesPanel
          codes={codes.recoveryCodes}
          onClose={() => void closeCodes(codes.issuedAt)}
        />
      )}
      {codes === undefined && methods !== undefined && (
        <>
          <SettingRow
            label={methods.password === 'set' ? '設定済み' : '未設定'}
            hint={methods.passwordRemoval === 'needsPasskey' && '削除するには、先にパスキーを登録してください'}
          >
            {methods.passwordRemoval === 'available' && (
              <button
                type='button'
                class={dangerButtonClass}
                aria-label='パスワードを削除'
                disabled={busy}
                onClick={() => setDialog('remove')}
              >
                削除
              </button>
            )}
            {methods.password === 'unset' && !isSetting && (
              <button
                type='button'
                class={secondaryButtonClass}
                aria-label='パスワードを設定'
                onClick={() => setIsSetting(true)}
              >
                設定
              </button>
            )}
          </SettingRow>
          {methods.password === 'unset' && isSetting && (
            <NewPasswordForm
              recoverySignIn={methods.recoverySignIn}
              onSaved={async () => {
                setIsSetting(false);
                showToast('パスワードを設定しました');
                await reload();
                focusTitleIfLost();
              }}
              onCancel={() => {
                setIsSetting(false);
                focusTitleIfLost();
              }}
            />
          )}
          {(methods.password === 'unset' || methods.lastRecoveryCodeUsedAt !== null) && (
            <SettingRow
              label='復旧コード'
              hint={
                <>
                  {methods.password === 'unset' && <span class='block'>残り {methods.remainingRecoveryCodes}個</span>}
                  {methods.password === 'unset' && methods.recoveryCodesConfirmation === 'unconfirmed' && (
                    <span role='alert' class='block text-danger'>保存が未確認です。再発行して保存してください</span>
                  )}
                  {methods.lastRecoveryCodeUsedAt !== null && (
                    <span class='block'>最終使用日時: {formatPasskeyTimestamp(methods.lastRecoveryCodeUsedAt)}</span>
                  )}
                </>
              }
            >
              {methods.password === 'unset' && (
                <button
                  type='button'
                  class={secondaryButtonClass}
                  aria-label='復旧コードを再発行'
                  disabled={busy}
                  onClick={() => setDialog('reissue')}
                >
                  再発行
                </button>
              )}
            </SettingRow>
          )}
          {errorText !== '' && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{errorText}</Notice>}
        </>
      )}
      {dialog === 'remove' && methods !== undefined && (
        <ConfirmDialog
          title='パスワードを削除しますか'
          confirmLabel='パスキーで確認して削除'
          tone='danger'
          onConfirm={() => void issue('remove')}
          onCancel={() => setDialog('closed')}
        >
          パスワードではログインできなくなります。復旧コードを10個発行し、ほかの端末のログインを終了します。連携しているアプリも再ログインが必要です。
          {methods.suggestsAnotherPasskey && (
            <span class='mt-2 block'>パスキーが1つだけのため、2つ目の登録を推奨します。</span>
          )}
        </ConfirmDialog>
      )}
      {dialog === 'reissue' && (
        <ConfirmDialog
          title='復旧コードを再発行しますか'
          confirmLabel='パスキーで確認して再発行'
          onConfirm={() => void issue('reissue')}
          onCancel={() => setDialog('closed')}
        >
          発行済みの復旧コードはすべて使えなくなります。ほかの端末のログインを終了します。連携しているアプリも再ログインが必要です。
        </ConfirmDialog>
      )}
    </SettingsSection>
  );
};
