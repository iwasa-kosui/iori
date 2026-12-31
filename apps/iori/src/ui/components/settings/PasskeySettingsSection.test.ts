import { startRegistration } from '@simplewebauthn/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findNode, render, resetHooks } from '../../../testing/hookHarness.ts';
import {
  fetchPasskeyCredentials,
  fetchRegistrationOptions,
  PasskeyApiError,
  registerPasskey,
} from '../../api/passkeyClient.ts';
import { AddPasskeyForm, PasskeySettingsSection } from './PasskeySettingsSection.tsx';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../../testing/hookHarness.ts')).hookStubs,
}));
vi.mock('@simplewebauthn/browser', () => ({ startRegistration: vi.fn() }));
vi.mock('../toast.ts', () => ({ showToast: vi.fn() }));
vi.mock('./focus.ts', () => ({ focusTitleIfLost: vi.fn() }));
vi.mock('../../api/passkeyClient.ts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../api/passkeyClient.ts')>(),
  fetchRegistrationOptions: vi.fn(),
  registerPasskey: vi.fn(),
  fetchPasskeyCredentials: vi.fn(),
}));

const settled = () => new Promise((resolve) => setTimeout(resolve));

const openForm = (findRegistered: () => Promise<'registered' | 'notRegistered' | 'unknown'>) => {
  const onAdded = vi.fn();
  const view = () =>
    render(() =>
      AddPasskeyForm({
        proof: 'password',
        recoverySignIn: 'unavailable',
        findRegistered,
        onAdded,
        onCancel: () => {},
        onRecoveryExpired: () => {},
      })
    );
  const submit = async () => {
    const form = findNode(view(), ({ props }) => 'onSubmit' in props)!;
    (form.props.onSubmit as (event: unknown) => void)({ preventDefault: () => {} });
    await settled();
  };
  const isReadyToRegister = () =>
    findNode(view(), ({ props, children }) => props.type === 'submit' && String(children) === 'パスキーを登録')
      !== undefined;
  return { onAdded, submit, isReadyToRegister };
};

describe('パスキーの登録の応答を受け取れなかったとき', () => {
  beforeEach(() => {
    resetHooks();
    vi.clearAllMocks();
    vi.mocked(fetchRegistrationOptions).mockResolvedValue({ challenge: 'c' } as never);
    vi.mocked(startRegistration).mockResolvedValue({ id: 'new-credential' } as never);
  });

  it.each([
    ['通信エラー', new TypeError('Failed to fetch')],
    ['サーバーの拒否', new PasskeyApiError(400, 'registration_failed')],
  ])('%sでは、使ったチャレンジを捨てて次の押下で取得し直す', async (_name, error) => {
    vi.mocked(registerPasskey).mockRejectedValue(error);
    const form = openForm(async () => 'notRegistered');
    await form.submit();
    expect(form.isReadyToRegister()).toBe(true);

    await form.submit();
    expect(form.isReadyToRegister()).toBe(false);
    await form.submit();

    expect(startRegistration).toHaveBeenCalledOnce();
    expect(fetchRegistrationOptions).toHaveBeenCalledTimes(2);
    expect(form.onAdded).not.toHaveBeenCalled();
  });

  it('サーバーに保存済みなら、登録済みとして扱う', async () => {
    vi.mocked(registerPasskey).mockRejectedValue(new TypeError('Failed to fetch'));
    const findRegistered = vi.fn(async () => 'registered' as const);
    const form = openForm(findRegistered);
    await form.submit();

    await form.submit();

    expect(findRegistered).toHaveBeenCalledWith('new-credential');
    expect(form.onAdded).toHaveBeenCalledOnce();
  });

  it('端末での操作を取り消しただけなら、同じチャレンジで続けられる', async () => {
    vi.mocked(startRegistration).mockRejectedValueOnce(
      Object.assign(new Error('cancelled'), { name: 'NotAllowedError' }),
    );
    const findRegistered = vi.fn(async () => 'notRegistered' as const);
    const form = openForm(findRegistered);
    await form.submit();

    await form.submit();

    expect(form.isReadyToRegister()).toBe(true);
    expect(findRegistered).not.toHaveBeenCalled();
  });

  it('一覧とログイン方法を読み直し、保存されたかどうかを返す', async () => {
    const reload = vi.fn(async () => undefined);
    const state = { methods: { registrationProof: 'password' }, failed: false, reload } as never;
    const section = () => render(() => PasskeySettingsSection({ state }));
    const button = findNode(section(), ({ props }) => props['aria-label'] === 'パスキーを追加')!;
    (button.props.onClick as () => void)();
    const form = findNode(section(), ({ tag }) => tag === AddPasskeyForm)!;
    const findRegistered = form.props.findRegistered as (id: string) => Promise<string>;

    vi.mocked(fetchPasskeyCredentials).mockResolvedValueOnce([{ credentialId: 'saved' }] as never);
    const saved = await findRegistered('saved');
    vi.mocked(fetchPasskeyCredentials).mockResolvedValueOnce([]);
    const missing = await findRegistered('saved');
    vi.mocked(fetchPasskeyCredentials).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const unknown = await findRegistered('saved');

    expect([saved, missing, unknown]).toEqual(['registered', 'notRegistered', 'unknown']);
    expect(reload).toHaveBeenCalledTimes(3);
  });
});
