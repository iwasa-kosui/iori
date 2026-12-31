import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { z } from 'zod/v4';

import { WebAuthnChallengeId } from '../../../domain/passkey/webAuthnChallengeId.ts';
import type { PasskeyAssertion } from '../../../useCase/verifyPasskeyReauthentication.ts';

const base64Url = z.string().min(1);

export const authenticationResponseSchema = z.object({
  id: base64Url,
  rawId: base64Url,
  type: z.literal('public-key'),
  authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  clientExtensionResults: z.looseObject({}),
  response: z.looseObject({
    clientDataJSON: base64Url,
    authenticatorData: base64Url,
    signature: base64Url,
    userHandle: base64Url.optional(),
  }),
});

export const passkeyAssertionSchema = z.object({
  challengeId: WebAuthnChallengeId.zodType,
  response: authenticationResponseSchema,
});

export const toPasskeyAssertion = (parsed: z.output<typeof passkeyAssertionSchema>): PasskeyAssertion => ({
  challengeId: parsed.challengeId,
  response: parsed.response as AuthenticationResponseJSON,
});
