import { type Child, useCallback, useEffect, useState } from 'hono/jsx';

import {
  blueskyAccountSwitchCountRows,
  type BlueskyAccountSwitchCounts,
  blueskyAccountSwitchFailureMessage,
  type BlueskyAccountSwitchState,
  blueskyCredentialChatLabel,
  blueskyCredentialDeleteFailureMessage,
  blueskyCredentialLoadFailureMessage,
  blueskyCredentialSaveFailureMessage,
  type BlueskyCredentialStatus,
  blueskyCredentialVerifiedAtLabel,
  type BlueskyDidMismatch,
  blueskyDidMismatchOf,
  type BlueskyIdentityProof,
  deleteBlueskyCredential,
  fetchBlueskyAccountSwitch,
  fetchBlueskyAccountSwitchPreview,
  fetchBlueskyCredential,
  isBlueskyAccountChangedError,
  isBlueskyAccountSwitchConfirmed,
  saveBlueskyCredential,
  startBlueskyAccountSwitch,
} from '../api/blueskyCredentialClient.ts';
import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { PasskeyInterruptedError } from '../api/passkeyCeremony.ts';
import { proveWithPasskey } from '../api/passwordClient.ts';
import { clearAllCache } from '../api/responseCache.ts';
import { clearHomeSnapshot } from '../hooks/homeSnapshot.ts';
import { passkeyRegistrationFailureMessage } from '../pages/passkeyUi.ts';
import { Loading, Notice } from './Notice.tsx';
import { focusTitleIfLost } from './settings/focus.ts';
import { rowPaddingClass, sectionActionClass, SettingRow } from './settings/SettingRow.tsx';
import { notifySettingsChanged } from './settings/settingsChanged.ts';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './styles.ts';
import { showToast } from './toast.ts';

type CredentialState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; message: string }>
  | Readonly<{ kind: 'ready'; status: BlueskyCredentialStatus }>;

type PreviewState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error' }>
  | Readonly<{ kind: 'ready'; counts: BlueskyAccountSwitchCounts }>;

type PendingSwitch = Readonly<{
  identifier: string;
  appPassword: string;
  mismatch: BlueskyDidMismatch;
}>;

const SWITCH_POLL_INTERVAL_MS = 10_000;

const mutedTextClass = 'text-muted';
const summaryClass = 'min-h-10 cursor-pointer py-2 text-sm text-muted touch:min-h-11 hover:text-ink';

const StatusRow = ({ label, value }: Readonly<{ label: string; value: string }>) => (
  <div class='flex gap-2 text-sm'>
    <dt class={`${mutedTextClass} shrink-0`}>{label}</dt>
    <dd class='text-ink break-all'>{value}</dd>
  </div>
);

export const BlueskyCredentialStatusView = (
  { status, action, error }: Readonly<{ status: BlueskyCredentialStatus; action?: Child; error?: string | undefined }>,
) => (
  <SettingRow
    label={`@${status.handle ?? status.did}`}
    hint='連携中'
    status={error !== undefined && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{error}</Notice>}
  >
    {action}
  </SettingRow>
);

const BlueskyCredentialDetails = ({ status }: Readonly<{ status: BlueskyCredentialStatus }>) => (
  <>
    <SettingRow
      label='メッセージ'
      hint={status.chatPermitted === false && (
        <span role='status'>DM を使うには、DM へのアクセスを許可したアプリパスワードに更新してください。</span>
      )}
    >
      <span class='text-sm text-muted'>{blueskyCredentialChatLabel(status.chatPermitted)}</span>
    </SettingRow>
    <details class={rowPaddingClass}>
      <summary class={summaryClass}>詳細</summary>
      <dl class='space-y-1 pb-3'>
        <StatusRow label='DID' value={status.did ?? '未確認'} />
        <StatusRow label='最終確認日時' value={blueskyCredentialVerifiedAtLabel(status.verifiedAt)} />
      </dl>
    </details>
  </>
);

/** unknown はログイン方法の取得前。本人確認の方法が決まるまで送信できない */
type IdentityProofKind = 'password' | 'passkey' | 'unknown';

type CredentialFormViewProps = Readonly<{
  identityProof?: IdentityProofKind;
  identifier: string;
  appPassword: string;
  currentPassword: string;
  submitting: boolean;
  error: string | undefined;
  onIdentifierInput: (value: string) => void;
  onAppPasswordInput: (value: string) => void;
  onCurrentPasswordInput: (value: string) => void;
  onSubmit: (event: Event) => void;
}>;

const valueOf = (event: Event): string => (event.target as HTMLInputElement).value;

export const CredentialFormView = (
  {
    identityProof = 'password',
    identifier,
    appPassword,
    currentPassword,
    submitting,
    error,
    onIdentifierInput,
    onAppPasswordInput,
    onCurrentPasswordInput,
    onSubmit,
  }: CredentialFormViewProps,
) => (
  <form onSubmit={onSubmit}>
    <div>
      <SettingRow label='ハンドルまたは DID' htmlFor='bluesky-identifier' wide>
        <input
          id='bluesky-identifier'
          type='text'
          class={inputClass}
          value={identifier}
          onInput={(event: Event) => onIdentifierInput(valueOf(event))}
        />
      </SettingRow>
      <SettingRow label='アプリパスワード' htmlFor='bluesky-app-password' wide>
        <input
          id='bluesky-app-password'
          type='password'
          autocomplete='off'
          class={inputClass}
          value={appPassword}
          onInput={(event: Event) => onAppPasswordInput(valueOf(event))}
        />
      </SettingRow>
      {identityProof === 'password' && (
        <SettingRow label='iori のパスワード' htmlFor='bluesky-current-password' wide>
          <input
            id='bluesky-current-password'
            type='password'
            autocomplete='current-password'
            class={inputClass}
            value={currentPassword}
            onInput={(event: Event) => onCurrentPasswordInput(valueOf(event))}
          />
        </SettingRow>
      )}
    </div>
    {error !== undefined && <Notice tone='error' class={rowPaddingClass}>{error}</Notice>}
    <div class={sectionActionClass}>
      <button type='submit' class={primaryButtonClass} disabled={submitting || identityProof === 'unknown'}>
        {identityProof === 'passkey' ? 'パスキーで確認して連携' : '連携'}
      </button>
    </div>
  </form>
);

type AccountSwitchConfirmViewProps = Readonly<{
  identityProof?: IdentityProofKind;
  mismatch: BlueskyDidMismatch;
  preview: PreviewState;
  confirmHandle: string;
  currentPassword: string;
  submitting: boolean;
  error: string | undefined;
  onConfirmHandleInput: (value: string) => void;
  onCurrentPasswordInput: (value: string) => void;
  onSubmit: (event: Event) => void;
  onCancel: () => void;
  onRetryPreview: () => void;
}>;

export const AccountSwitchConfirmView = (
  {
    identityProof = 'password',
    mismatch,
    preview,
    confirmHandle,
    currentPassword,
    submitting,
    error,
    onConfirmHandleInput,
    onCurrentPasswordInput,
    onSubmit,
    onCancel,
    onRetryPreview,
  }: AccountSwitchConfirmViewProps,
) => (
  <form class={`space-y-3 py-3 ${rowPaddingClass}`} onSubmit={onSubmit}>
    <h3 class='text-base font-medium text-ink'>アカウントの切り替え</h3>
    <dl class='space-y-1'>
      <StatusRow label='いまのアカウント' value={mismatch.current.handle ?? mismatch.current.did} />
      <StatusRow label='新しいアカウント' value={mismatch.next.handle} />
    </dl>
    <div class='space-y-1'>
      <p class='text-sm text-ink'>
        切り替えると、前のアカウントのために iori に保存したデータを削除します。
      </p>
      {preview.kind === 'loading' && <p class={`text-sm ${mutedTextClass}`}>削除する件数を読み込んでいます</p>}
      {preview.kind === 'error' && (
        <div class='space-y-2'>
          <p role='alert' class='text-sm text-danger'>件数を読み込めませんでした。</p>
          <button type='button' class={secondaryButtonClass} disabled={submitting} onClick={onRetryPreview}>
            再読み込み
          </button>
        </div>
      )}
      {preview.kind === 'ready' && (
        <dl class='space-y-1'>
          {blueskyAccountSwitchCountRows(preview.counts).map((row) => (
            <StatusRow label={row.label} value={`${row.count} 件`} />
          ))}
        </dl>
      )}
    </div>
    <ul class='list-disc pl-5 space-y-1 text-sm text-ink'>
      <li>削除の対象には、iori の中のブックマーク、ミュート、ブロックも入ります。</li>
      <li>
        自分の投稿と前の Bluesky の投稿との結び付き（送信済みのアイコンのリンクと、引用のときの Bluesky
        の引用）も削除されます。
      </li>
      <li>前のアカウントの Bluesky 上の投稿、いいね、フォローは残ります。</li>
      <li>iori の投稿と Fediverse のデータは削除されません。</li>
      <li>前のアカウントに送った投稿は、新しいアカウントには送り直しません。</li>
    </ul>
    <label class='block'>
      <span class={labelClass}>新しいアカウントのハンドル（確認）</span>
      <input
        type='text'
        autocomplete='off'
        class={inputClass}
        value={confirmHandle}
        onInput={(event: Event) => onConfirmHandleInput(valueOf(event))}
      />
    </label>
    {identityProof === 'password' && (
      <label class='block'>
        <span class={labelClass}>iori のパスワード</span>
        <input
          type='password'
          autocomplete='current-password'
          class={inputClass}
          value={currentPassword}
          onInput={(event: Event) => onCurrentPasswordInput(valueOf(event))}
        />
      </label>
    )}
    <div class='flex gap-2'>
      <button
        type='submit'
        class={primaryButtonClass}
        disabled={submitting || identityProof === 'unknown' || preview.kind !== 'ready'
          || !isBlueskyAccountSwitchConfirmed(confirmHandle, mismatch.next.handle)}
      >
        {identityProof === 'passkey' ? 'パスキーで確認して切り替え' : '切り替えてデータを削除'}
      </button>
      <button type='button' class={secondaryButtonClass} disabled={submitting} onClick={onCancel}>キャンセル</button>
    </div>
    {error !== undefined && <Notice tone='error'>{error}</Notice>}
  </form>
);

export const AccountSwitchStatusView = (
  { state, finished }: Readonly<{ state: BlueskyAccountSwitchState | undefined; finished: boolean }>,
) => (
  <>
    {state?.state === 'purging' && (
      <div class={`space-y-1 py-3 ${rowPaddingClass}`}>
        <p role='status' class='text-sm text-ink'>
          切り替え中です。前のアカウントのデータを削除しています。
        </p>
        <p class={`text-sm ${mutedTextClass}`}>試行回数: {state.attempts} 回</p>
        {state.lastError !== null && <p class={`text-sm break-all ${mutedTextClass}`}>{state.lastError}</p>}
        {state.stalled && <p role='alert' class='text-sm text-danger'>切り替えが止まっています。</p>}
      </div>
    )}
    {finished && state?.state !== 'purging' && (
      <p role='status' class={`py-2 text-sm text-ink ${rowPaddingClass}`}>切り替えが完了しました。</p>
    )}
  </>
);

export const BlueskyCredentialSection = (
  { identityProof = 'password' }: Readonly<{ identityProof?: IdentityProofKind }>,
) => {
  const proveIdentity = async (
    purpose: 'linkBlueskyAccount' | 'switchBlueskyAccount',
    password: string,
  ): Promise<BlueskyIdentityProof> =>
    identityProof === 'password' ? { currentPassword: password } : { passkey: await proveWithPasskey(purpose) };

  const [state, setState] = useState<CredentialState>({ kind: 'loading' });
  const [identifier, setIdentifier] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [isUpdating, setIsUpdating] = useState(false);
  const [switchState, setSwitchState] = useState<BlueskyAccountSwitchState | undefined>(undefined);
  const [switchFinished, setSwitchFinished] = useState(false);
  const [pending, setPending] = useState<PendingSwitch | undefined>(undefined);
  const [preview, setPreview] = useState<PreviewState>({ kind: 'loading' });
  const [confirmHandle, setConfirmHandle] = useState('');
  const [switchPassword, setSwitchPassword] = useState('');
  const [switchError, setSwitchError] = useState<string | undefined>(undefined);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'ready', status: await fetchBlueskyCredential() });
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to load the Bluesky credential status:', cause);
      setState({ kind: 'error', message: blueskyCredentialLoadFailureMessage(cause) });
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      setState({ kind: 'ready', status: await fetchBlueskyCredential() });
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to refresh the Bluesky credential status:', cause);
    }
  }, []);

  const loadSwitch = useCallback(async () => {
    try {
      setSwitchState(await fetchBlueskyAccountSwitch());
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to load the Bluesky account switch state:', cause);
    }
  }, []);

  const pollSwitch = useCallback(async () => {
    try {
      const next = await fetchBlueskyAccountSwitch();
      setSwitchState(next);
      if (next.state === 'idle') {
        setSwitchFinished(true);
        await refreshStatus();
        notifySettingsChanged();
      }
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to poll the Bluesky account switch state:', cause);
    }
  }, [refreshStatus]);

  const loadPreview = useCallback(async () => {
    setPreview({ kind: 'loading' });
    try {
      setPreview({ kind: 'ready', counts: (await fetchBlueskyAccountSwitchPreview()).counts });
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to load the Bluesky account switch preview:', cause);
      setPreview({ kind: 'error' });
    }
  }, []);

  useEffect(() => {
    void load();
    void loadSwitch();
  }, [load, loadSwitch]);

  const purging = switchState?.state === 'purging';

  useEffect(() => {
    if (!purging) return;
    const timer = setInterval(() => void pollSwitch(), SWITCH_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [purging, pollSwitch]);

  const closeConfirm = () => {
    setPending(undefined);
    setConfirmHandle('');
    setSwitchPassword('');
    setSwitchError(undefined);
  };

  const handleSubmit = async (event: Event) => {
    event.preventDefault();
    if (submitting || identityProof === 'unknown') return;
    setSubmitting(true);
    setError(undefined);
    setDeleteError(undefined);
    try {
      const status = await saveBlueskyCredential({
        identifier: identifier.trim(),
        appPassword,
        ...await proveIdentity('linkBlueskyAccount', currentPassword),
      });
      setIdentifier('');
      setAppPassword('');
      setCurrentPassword('');
      setState({ kind: 'ready', status });
      setIsUpdating(false);
      showToast('保存しました');
      notifySettingsChanged();
      focusTitleIfLost();
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      const mismatch = blueskyDidMismatchOf(cause);
      if (mismatch !== undefined) {
        setPending({ identifier: identifier.trim(), appPassword, mismatch });
        setIdentifier('');
        setAppPassword('');
        setCurrentPassword('');
        void loadPreview();
        return;
      }
      if (cause instanceof PasskeyInterruptedError) {
        setError(passkeyRegistrationFailureMessage(cause));
        return;
      }
      console.error('Failed to save the Bluesky credential:', cause);
      setError(blueskyCredentialSaveFailureMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitch = async (event: Event) => {
    event.preventDefault();
    if (submitting || identityProof === 'unknown' || pending === undefined || preview.kind !== 'ready') return;
    if (!isBlueskyAccountSwitchConfirmed(confirmHandle, pending.mismatch.next.handle)) return;
    setSubmitting(true);
    setSwitchError(undefined);
    setError(undefined);
    try {
      const next = await startBlueskyAccountSwitch({
        identifier: pending.identifier,
        appPassword: pending.appPassword,
        ...await proveIdentity('switchBlueskyAccount', switchPassword),
        fromDid: pending.mismatch.current.did,
        toDid: pending.mismatch.next.did,
      });
      closeConfirm();
      clearAllCache();
      clearHomeSnapshot();
      setSwitchState(next);
      setSwitchFinished(false);
      setIsUpdating(false);
      void refreshStatus().then(notifySettingsChanged);
      focusTitleIfLost();
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      if (cause instanceof PasskeyInterruptedError) {
        setSwitchError(passkeyRegistrationFailureMessage(cause));
        return;
      }
      console.error('Failed to switch the Bluesky account:', cause);
      if (isBlueskyAccountChangedError(cause)) {
        closeConfirm();
        // 失敗の理由は入力欄と一緒に出すので、閉じたままにしない
        setIsUpdating(true);
        setError(blueskyAccountSwitchFailureMessage(cause));
        void refreshStatus();
      } else {
        setSwitchError(blueskyAccountSwitchFailureMessage(cause));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(undefined);
    setDeleteError(undefined);
    try {
      setState({ kind: 'ready', status: await deleteBlueskyCredential() });
      setIsUpdating(false);
      showToast('連携を解除しました');
      notifySettingsChanged();
      focusTitleIfLost();
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        window.location.href = '/sign-in';
        return;
      }
      console.error('Failed to delete the Bluesky credential:', cause);
      setDeleteError(blueskyCredentialDeleteFailureMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  const linked = state.kind === 'ready' && state.status.source === 'settings';
  const showsForm = !purging && pending === undefined && (!linked || isUpdating);

  return (
    <div>
      {state.kind === 'loading' && <Loading />}
      {state.kind === 'error' && (
        <div class={`space-y-3 py-3 ${rowPaddingClass}`}>
          <Notice tone='error'>{state.message}</Notice>
          <button type='button' class={secondaryButtonClass} onClick={load}>もう一度読み込む</button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          {linked && (
            <BlueskyCredentialStatusView
              status={state.status}
              error={deleteError}
              action={!purging && (
                <button type='button' class={secondaryButtonClass} disabled={submitting} onClick={handleDelete}>
                  連携を解除
                </button>
              )}
            />
          )}
          <AccountSwitchStatusView state={switchState} finished={switchFinished} />
          {!purging && pending !== undefined && (
            <AccountSwitchConfirmView
              identityProof={identityProof}
              mismatch={pending.mismatch}
              preview={preview}
              confirmHandle={confirmHandle}
              currentPassword={switchPassword}
              submitting={submitting}
              error={switchError}
              onConfirmHandleInput={setConfirmHandle}
              onCurrentPasswordInput={setSwitchPassword}
              onSubmit={handleSwitch}
              onCancel={closeConfirm}
              onRetryPreview={loadPreview}
            />
          )}
          {linked && !purging && pending === undefined && state.status.registrable && (
            <SettingRow label='アプリパスワード'>
              <button
                type='button'
                class={secondaryButtonClass}
                aria-expanded={isUpdating ? 'true' : 'false'}
                onClick={() => {
                  setError(undefined);
                  setIsUpdating(!isUpdating);
                }}
              >
                {isUpdating ? 'キャンセル' : '更新'}
              </button>
            </SettingRow>
          )}
          {showsForm && (state.status.registrable
            ? (
              <CredentialFormView
                identityProof={identityProof}
                identifier={identifier}
                appPassword={appPassword}
                currentPassword={currentPassword}
                submitting={submitting}
                error={error}
                onIdentifierInput={setIdentifier}
                onAppPasswordInput={setAppPassword}
                onCurrentPasswordInput={setCurrentPassword}
                onSubmit={handleSubmit}
              />
            )
            : (
              <p class={`py-3 text-sm ${mutedTextClass} ${rowPaddingClass}`}>登録するにはサーバーの設定が必要です。</p>
            ))}
          {!state.status.registrable && error !== undefined && (
            <Notice tone='error' class={rowPaddingClass}>{error}</Notice>
          )}
          {linked && <BlueskyCredentialDetails status={state.status} />}
        </>
      )}
    </div>
  );
};
