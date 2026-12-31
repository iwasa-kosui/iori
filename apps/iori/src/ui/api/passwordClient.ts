import { type AuthenticationResponseJSON, startAuthentication } from '@simplewebauthn/browser';
import { z } from 'zod/v4';

import { performPasskeyCeremony } from './passkeyCeremony.ts';
import { PasskeyApiError } from './passkeyClient.ts';

const signInMethodsZodType = z.object({
  password: z.enum(['set', 'unset']),
  passwordRemoval: z.enum(['unavailable', 'needsPasskey', 'available']),
  passkeyDeletion: z.enum(['allowed', 'lastPasskey']),
  identityProof: z.enum(['password', 'passkey']),
  registrationProof: z.enum(['password', 'passkey', 'recovery']),
  recoverySignIn: z.enum(['available', 'unavailable']),
  suggestsAnotherPasskey: z.boolean(),
  remainingRecoveryCodes: z.number(),
  lastRecoveryCodeUsedAt: z.string().nullable(),
  recoveryCodesConfirmation: z.enum(['confirmed', 'unconfirmed']),
});

export type SignInMethods = z.output<typeof signInMethodsZodType>;

export type ReauthenticationPurpose =
  | 'removePassword'
  | 'reissueRecoveryCodes'
  | 'restorePassword'
  | 'addPasskey'
  | 'linkBlueskyAccount'
  | 'switchBlueskyAccount';

export type PasskeyAssertionBody = Readonly<{ challengeId: string; response: AuthenticationResponseJSON }>;

const send = async (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<Response> => {
  const res = await fetch(`/auth/password${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    credentials: 'same-origin',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    const failure = z.object({ error: z.string() }).safeParse(await res.json().catch(() => undefined));
    throw new PasskeyApiError(res.status, failure.success ? failure.data.error : undefined);
  }
  return res;
};

export const fetchSignInMethods = async (): Promise<SignInMethods> =>
  signInMethodsZodType.parse(await (await send('GET', '/status')).json());

export const proveWithPasskey = async (purpose: ReauthenticationPurpose): Promise<PasskeyAssertionBody> => {
  const res = await send('POST', '/reauthentication-options', { purpose });
  const { options, challengeId } = await res.json() as {
    options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
    challengeId: string;
  };
  return { challengeId, response: await performPasskeyCeremony(() => startAuthentication({ optionsJSON: options })) };
};

const recoveryCodesZodType = z.object({ recoveryCodes: z.array(z.string()), issuedAt: z.number() });

export type IssuedRecoveryCodes = z.output<typeof recoveryCodesZodType>;

export const removePassword = async (passkey: PasskeyAssertionBody): Promise<IssuedRecoveryCodes> =>
  recoveryCodesZodType.parse(await (await send('POST', '/removal', { passkey })).json());

export const reissueRecoveryCodes = async (passkey: PasskeyAssertionBody): Promise<IssuedRecoveryCodes> =>
  recoveryCodesZodType.parse(await (await send('POST', '/recovery-codes', { passkey })).json());

export const confirmRecoveryCodes = async (issuedAt: number): Promise<void> => {
  await send('POST', '/recovery-codes/confirmation', { issuedAt });
};

export const restorePassword = async (password: string, passkey: PasskeyAssertionBody): Promise<void> => {
  await send('PUT', '', { password, passkey });
};
