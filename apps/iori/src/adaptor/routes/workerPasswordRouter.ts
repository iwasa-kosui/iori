import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod/v4';

import { Instant } from '../../domain/instant/instant.ts';
import { ReauthenticationPurpose } from '../../domain/passkey/webAuthnChallenge.ts';
import { Password } from '../../domain/password/password.ts';
import type { SessionId } from '../../domain/session/sessionId.ts';
import type { UserId } from '../../domain/user/userId.ts';
import type { ConfirmRecoveryCodesUseCase } from '../../useCase/confirmRecoveryCodes.ts';
import type { GetSignInMethodsUseCase } from '../../useCase/getSignInMethods.ts';
import type { ReissueRecoveryCodesUseCase } from '../../useCase/reissueRecoveryCodes.ts';
import type { RemovePasswordUseCase } from '../../useCase/removePassword.ts';
import type { RestorePasswordUseCase } from '../../useCase/restorePassword.ts';
import type { StartPasskeyReauthenticationUseCase } from '../../useCase/startPasskeyReauthentication.ts';
import { passkeyAssertionSchema, toPasskeyAssertion } from './helper/passkeyAssertion.ts';
import { readRequestBody } from './helper/requestBody.ts';
import {
  getMastodonPrincipal,
  isSameOriginRequest,
  type MastodonAuthEnv,
  type MastodonAuthn,
} from './mastodonAuthn.ts';

export type WorkerPasswordRouterDeps = Readonly<{
  getSignInMethodsUseCase: GetSignInMethodsUseCase;
  startPasskeyReauthenticationUseCase: StartPasskeyReauthenticationUseCase;
  removePasswordUseCase: RemovePasswordUseCase;
  reissueRecoveryCodesUseCase: ReissueRecoveryCodesUseCase;
  restorePasswordUseCase: RestorePasswordUseCase;
  confirmRecoveryCodesUseCase: ConfirmRecoveryCodesUseCase;
  authn: MastodonAuthn;
}>;

const reauthenticationBodySchema = z.object({ purpose: ReauthenticationPurpose.zodType });
const assertionBodySchema = z.object({ passkey: passkeyAssertionSchema });
const restorationBodySchema = z.object({ password: z.string(), passkey: passkeyAssertionSchema });
const confirmationBodySchema = z.object({ issuedAt: Instant.zodType });

type SessionUser = Readonly<{ userId: UserId; sessionId: SessionId }>;

const sessionUser = (c: Context<MastodonAuthEnv>): SessionUser | undefined => {
  const principal = getMastodonPrincipal(c);
  return principal?.source === 'session' && principal.userId !== null && principal.sessionId !== null
    ? { userId: principal.userId, sessionId: principal.sessionId }
    : undefined;
};

const requireSameOrigin: MiddlewareHandler = async (c, next) => {
  if (!isSameOriginRequest(c.req.raw)) return c.json({ error: 'Forbidden' }, 403);
  await next();
};

const noStore: MiddlewareHandler = async (c, next) => {
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
};

const failure = (c: Context, type: string) => {
  switch (type) {
    case 'InvalidPasskeyProofError':
      return c.json({ error: 'invalid_passkey' }, 403);
    case 'PasskeyRequiredError':
      return c.json({ error: 'passkey_required' }, 409);
    case 'PasswordNotSetError':
      return c.json({ error: 'password_not_set' }, 409);
    default:
      return c.json({ error: 'password_already_set' }, 409);
  }
};

export const createWorkerPasswordRouter = ({
  getSignInMethodsUseCase,
  startPasskeyReauthenticationUseCase,
  removePasswordUseCase,
  reissueRecoveryCodesUseCase,
  restorePasswordUseCase,
  confirmRecoveryCodesUseCase,
  authn,
}: WorkerPasswordRouterDeps): Hono<MastodonAuthEnv> => {
  const unauthorized = (c: Context) => c.json({ error: 'unauthorized' }, 401);
  const invalidRequest = (c: Context) => c.json({ error: 'invalid_request' }, 400);

  return new Hono<MastodonAuthEnv>()
    .use(noStore)
    .get('/status', authn.optionalAuth, async (c) => {
      const user = sessionUser(c);
      if (user === undefined) return unauthorized(c);
      const { val } = await getSignInMethodsUseCase.run(user);
      if (val === undefined) throw new Error('unreachable');
      const { recoveryCodes, ...methods } = val;
      return c.json({
        ...methods,
        recoveryCodesConfirmation: recoveryCodes.confirmation,
        remainingRecoveryCodes: recoveryCodes.remaining,
        lastRecoveryCodeUsedAt: recoveryCodes.lastUsedAt === null
          ? null
          : new Date(recoveryCodes.lastUsedAt).toISOString(),
      });
    })
    .post('/reauthentication-options', requireSameOrigin, authn.optionalAuth, async (c) => {
      const user = sessionUser(c);
      if (user === undefined) return unauthorized(c);
      const body = reauthenticationBodySchema.safeParse(await readRequestBody(c));
      if (!body.success) return invalidRequest(c);
      const started = await startPasskeyReauthenticationUseCase.run({ userId: user.userId, ...body.data });
      return started.ok ? c.json(started.val) : failure(c, started.err.type);
    })
    .post('/removal', requireSameOrigin, authn.optionalAuth, async (c) => {
      const user = sessionUser(c);
      if (user === undefined) return unauthorized(c);
      const body = assertionBodySchema.safeParse(await readRequestBody(c));
      if (!body.success) return invalidRequest(c);
      const removed = await removePasswordUseCase.run({ ...user, assertion: toPasskeyAssertion(body.data.passkey) });
      return removed.ok ? c.json(removed.val) : failure(c, removed.err.type);
    })
    .post('/recovery-codes', requireSameOrigin, authn.optionalAuth, async (c) => {
      const user = sessionUser(c);
      if (user === undefined) return unauthorized(c);
      const body = assertionBodySchema.safeParse(await readRequestBody(c));
      if (!body.success) return invalidRequest(c);
      const reissued = await reissueRecoveryCodesUseCase.run({
        userId: user.userId,
        assertion: toPasskeyAssertion(body.data.passkey),
      });
      return reissued.ok ? c.json(reissued.val) : failure(c, reissued.err.type);
    })
    .post('/recovery-codes/confirmation', requireSameOrigin, authn.optionalAuth, async (c) => {
      const user = sessionUser(c);
      if (user === undefined) return unauthorized(c);
      const body = confirmationBodySchema.safeParse(await readRequestBody(c));
      if (!body.success) return invalidRequest(c);
      const confirmed = await confirmRecoveryCodesUseCase.run({ userId: user.userId, ...body.data });
      return confirmed.ok ? c.body(null, 204) : c.json({ error: 'recovery_codes_replaced' }, 409);
    })
    .put('/', requireSameOrigin, authn.optionalAuth, async (c) => {
      const user = sessionUser(c);
      if (user === undefined) return unauthorized(c);
      const body = restorationBodySchema.safeParse(await readRequestBody(c));
      if (!body.success) return invalidRequest(c);
      const password = Password.parse(body.data.password);
      if (!password.ok) return c.json({ error: 'weak_password' }, 400);
      const restored = await restorePasswordUseCase.run({
        userId: user.userId,
        password: password.val,
        assertion: toPasskeyAssertion(body.data.passkey),
      });
      return restored.ok ? c.body(null, 204) : failure(c, restored.err.type);
    });
};
