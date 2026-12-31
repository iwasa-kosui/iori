import { isPasskeyCancellation, PasskeyInterruptedError } from '../api/passkeyCeremony.ts';
import { isPasskeyApiError } from '../api/passkeyClient.ts';
import type { SignInMethods } from '../api/passwordClient.ts';

export const PASSKEY_SIGN_IN_FAILED_MESSAGE = 'パスキーでログインできませんでした';
export const PASSKEY_REGISTER_FAILED_MESSAGE = 'パスキーを登録できませんでした';
export const PASSKEY_INVALID_PASSWORD_MESSAGE = 'パスワードが違います';
export const PASSKEY_DELETE_FAILED_MESSAGE = 'パスキーを削除できませんでした';
export const PASSKEY_LOAD_FAILED_MESSAGE = 'パスキーの一覧を読み込めませんでした';
export const PASSKEY_NEVER_USED_LABEL = '未使用';
export const PASSKEY_CANCELLED_MESSAGE = 'パスキーの操作がキャンセルされたか、時間切れになりました';
export const PASSKEY_BLOCKED_MESSAGE = 'ブラウザがパスキーの操作を開始しませんでした。もう一度ボタンを押してください';
export const PASSKEY_PROOF_FAILED_MESSAGE = 'パスキーで本人確認ができませんでした';
export const PASSKEY_LAST_ONE_MESSAGE = 'パスワードが未設定のため、最後のパスキーは削除できません';

export const RESULT_UNKNOWN_MESSAGE = '処理の結果を受け取れませんでした。表示中の状態を確認してください';
export const RECOVERY_SIGN_IN_GUIDE = 'パスキーが使えない場合は、ログアウトして別の復旧コードでログインしてください';

export const recoveredMessage = (remaining: number): string =>
  `復旧コードでログインしました。新しいパスキーの登録が必要です。復旧コードの残りは${remaining}個です。`;

export { isPasskeyCancellation };

const interruptionMessage = (error: PasskeyInterruptedError): string =>
  error.reason === 'blocked' ? PASSKEY_BLOCKED_MESSAGE : PASSKEY_CANCELLED_MESSAGE;

export const passkeySignInFailureMessage = (error: unknown): string | undefined =>
  isPasskeyCancellation(error) ? undefined : PASSKEY_SIGN_IN_FAILED_MESSAGE;

export const passkeyRegistrationFailureMessage = (error: unknown): string | undefined => {
  if (error instanceof PasskeyInterruptedError) return interruptionMessage(error);
  if (isPasskeyCancellation(error)) return undefined;
  if (isPasskeyApiError(error) && error.code === 'invalid_password') return PASSKEY_INVALID_PASSWORD_MESSAGE;
  if (isPasskeyApiError(error) && error.code === 'invalid_passkey') return PASSKEY_PROOF_FAILED_MESSAGE;
  return PASSKEY_REGISTER_FAILED_MESSAGE;
};

export const passwordOperationFailureMessage = (error: unknown, fallback: string): string | undefined => {
  if (error instanceof PasskeyInterruptedError) return interruptionMessage(error);
  if (isPasskeyCancellation(error)) return undefined;
  if (isPasskeyApiError(error) && error.code === 'invalid_passkey') return PASSKEY_PROOF_FAILED_MESSAGE;
  return fallback;
};

const isPasskeyProofFailure = (error: unknown): boolean =>
  error instanceof PasskeyInterruptedError || (isPasskeyApiError(error) && error.code === 'invalid_passkey');

export const withRecoverySignInGuide = (
  message: string | undefined,
  error: unknown,
  recoverySignIn: SignInMethods['recoverySignIn'],
): string | undefined =>
  message !== undefined && recoverySignIn === 'available' && isPasskeyProofFailure(error)
    ? `${message}。${RECOVERY_SIGN_IN_GUIDE}`
    : message;

export const formatPasskeyTimestamp = (iso: string, timeZone?: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('ja-JP', timeZone === undefined ? {} : { timeZone });
};

export const formatPasskeyLastUsedAt = (iso: string | null, timeZone?: string): string =>
  iso === null ? PASSKEY_NEVER_USED_LABEL : formatPasskeyTimestamp(iso, timeZone);
