import { RA } from '@iwasa-kosui/result';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import { SessionId } from '../../../domain/session/sessionId.ts';
import { UserId } from '../../../domain/user/userId.ts';
import { createMockSessionResolver } from '../../../useCase/__tests__/helper/mockAdaptors.ts';
import { createMastodonAuthn } from '../mastodonAuthn.ts';
import { createWorkerPasswordRouter } from '../workerPasswordRouter.ts';

const ORIGIN = 'https://iori.test';

const createApp = () => {
  const userId = UserId.generate();
  const sessionId = SessionId.generate();
  const sessionResolver = createMockSessionResolver();
  sessionResolver.setSession({ sessionId, userId, expires: (Date.now() + 60_000) as never });
  const useCase = () => ({ run: vi.fn(async (_input: unknown) => RA.ok({ recoveryCodes: ['AAAA'] })) });
  const deps = {
    getSignInMethodsUseCase: useCase(),
    startPasskeyReauthenticationUseCase: useCase(),
    removePasswordUseCase: useCase(),
    reissueRecoveryCodesUseCase: useCase(),
    restorePasswordUseCase: useCase(),
    confirmRecoveryCodesUseCase: useCase(),
  };
  const authn = createMastodonAuthn({
    verifyAccessTokenUseCase: { run: vi.fn(async () => RA.ok({ userId, scopes: [], applicationId: 'app' })) } as never,
    sessionResolver,
  });
  const app = new Hono().route('/auth/password', createWorkerPasswordRouter({ ...deps, authn } as never));
  return { app, deps, userId, sessionId };
};

const passkey = {
  challengeId: '00000000-0000-4000-8000-000000000001',
  response: {
    id: 'cred',
    rawId: 'cred',
    type: 'public-key',
    clientExtensionResults: {},
    response: { clientDataJSON: 'a', authenticatorData: 'b', signature: 'c' },
  },
};

const writes = [
  ['POST', '/reauthentication-options', { purpose: 'removePassword' }],
  ['POST', '/removal', { passkey }],
  ['POST', '/recovery-codes', { passkey }],
  ['POST', '/recovery-codes/confirmation', { issuedAt: 1 }],
  ['PUT', '', { password: 'a-secure-password-with-16-characters', passkey }],
] as const;

const request = (
  app: ReturnType<typeof createApp>['app'],
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string>,
) =>
  app.request(`${ORIGIN}/auth/password${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

describe('createWorkerPasswordRouter', () => {
  it.each(writes)('%s %s は、別のオリジンからは 403 にする', async (method, path, body) => {
    const h = createApp();

    const response = await request(h.app, method, path, body, {
      Origin: 'https://evil.example',
      Cookie: `sessionId=${h.sessionId}`,
    });

    expect(response.status).toBe(403);
    for (const useCase of Object.values(h.deps)) expect(useCase.run).not.toHaveBeenCalled();
  });

  // パスワードの操作はブラウザーのセッションだけに許し、API のアクセストークンには許さない
  it.each(writes)('%s %s は、アクセストークンでは 401 にする', async (method, path, body) => {
    const h = createApp();

    const response = await request(h.app, method, path, body, { Origin: ORIGIN, Authorization: 'Bearer token' });

    expect(response.status).toBe(401);
    for (const useCase of Object.values(h.deps)) expect(useCase.run).not.toHaveBeenCalled();
  });

  it('復旧コードを含む応答はキャッシュさせない', async () => {
    const h = createApp();

    const response = await request(h.app, 'POST', '/removal', { passkey }, {
      Origin: ORIGIN,
      Cookie: `sessionId=${h.sessionId}`,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('再発行には、残すセッションとして操作中のセッションを渡す', async () => {
    const h = createApp();

    await request(h.app, 'POST', '/recovery-codes', { passkey }, {
      Origin: ORIGIN,
      Cookie: `sessionId=${h.sessionId}`,
    });

    expect(h.deps.reissueRecoveryCodesUseCase.run).toHaveBeenCalledWith(
      expect.objectContaining({ userId: h.userId, sessionId: h.sessionId }),
    );
  });

  it.each(
    [
      ['POST', '/removal', { recovery: true }],
      ['POST', '/recovery-codes', { recovery: true }],
      ['PUT', '', { password: 'a-secure-password-with-16-characters', recovery: true }],
    ] as const,
  )('%s %s は、復旧の許可を本人確認として受け付けず 400 にする', async (method, path, body) => {
    const h = createApp();

    const response = await request(h.app, method, path, body, {
      Origin: ORIGIN,
      Cookie: `sessionId=${h.sessionId}`,
    });

    expect(response.status).toBe(400);
    for (const useCase of Object.values(h.deps)) expect(useCase.run).not.toHaveBeenCalled();
  });

  it('弱いパスワードはユースケースを呼ばず 400 weak_password にする', async () => {
    const h = createApp();

    const response = await request(h.app, 'PUT', '', { password: 'short', passkey }, {
      Origin: ORIGIN,
      Cookie: `sessionId=${h.sessionId}`,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'weak_password' });
    expect(h.deps.restorePasswordUseCase.run).not.toHaveBeenCalled();
  });
});
