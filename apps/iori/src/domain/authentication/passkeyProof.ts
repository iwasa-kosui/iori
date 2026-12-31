import { err, ok, type Result } from '@iwasa-kosui/result';

import type { PasskeyCredential } from '../passkey/passkeyCredential.ts';
import type { PasskeyCredentialId } from '../passkey/passkeyCredentialId.ts';
import type { ReauthenticationPurpose } from '../passkey/webAuthnChallenge.ts';
import type { UserId } from '../user/userId.ts';

declare const PasskeyProofSym: unique symbol;

/** ある操作のために、本人のパスキーで認証できたことの証明 */
export type PasskeyProof<TPurpose extends ReauthenticationPurpose> = Readonly<{
  userId: UserId;
  credentialId: PasskeyCredentialId;
  purpose: TPurpose;
  [PasskeyProofSym]: true;
}>;

export type InvalidPasskeyProofError = Readonly<{
  type: 'InvalidPasskeyProofError';
  message: string;
}>;

export const InvalidPasskeyProofError = {
  create: (): InvalidPasskeyProofError => ({
    type: 'InvalidPasskeyProofError',
    message: 'The passkey authentication is invalid.',
  }),
} as const;

// 署名を検証した後の資格情報だけを渡すこと
const fromVerified = <TPurpose extends ReauthenticationPurpose>(
  credential: PasskeyCredential,
  expected: Readonly<{ userId: UserId; purpose: TPurpose }>,
): Result<PasskeyProof<TPurpose>, InvalidPasskeyProofError> =>
  credential.userId === expected.userId
    ? ok(
      { userId: expected.userId, credentialId: credential.credentialId, purpose: expected.purpose } as PasskeyProof<
        TPurpose
      >,
    )
    : err(InvalidPasskeyProofError.create());

export const PasskeyProof = {
  fromVerified,
} as const;
