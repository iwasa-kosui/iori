import { RA } from '@iwasa-kosui/result';

import type { InvalidPasskeyProofError } from '../domain/authentication/passkeyProof.ts';
import type { ReauthenticationPurpose } from '../domain/passkey/webAuthnChallenge.ts';
import type { UserId } from '../domain/user/userId.ts';
import type { UseCase } from './useCase.ts';
import type { InvalidCurrentPassword, VerifyCurrentPasswordUseCase } from './verifyCurrentPassword.ts';
import type { PasskeyAssertion, VerifyPasskeyReauthenticationUseCase } from './verifyPasskeyReauthentication.ts';

/** パスワードがある利用者はパスワードかパスキー、無い利用者はパスキーで本人確認する */
export type IdentityProof =
  | Readonly<{ kind: 'password'; password: string }>
  | Readonly<{ kind: 'passkey'; assertion: PasskeyAssertion }>;

export type IdentityNotVerified = InvalidCurrentPassword | InvalidPasskeyProofError;

export type VerifyIdentityUseCase = UseCase<
  Readonly<{ userId: UserId; purpose: ReauthenticationPurpose; proof: IdentityProof }>,
  void,
  IdentityNotVerified
>;

type Deps = Readonly<{
  verifyCurrentPassword: VerifyCurrentPasswordUseCase;
  verifyPasskeyReauthentication: VerifyPasskeyReauthenticationUseCase;
}>;

const create = ({ verifyCurrentPassword, verifyPasskeyReauthentication }: Deps): VerifyIdentityUseCase => ({
  run: async ({ userId, purpose, proof }) => {
    if (proof.kind === 'password') return verifyCurrentPassword.run({ userId, password: proof.password });
    const verified = await verifyPasskeyReauthentication.run({ userId, purpose, assertion: proof.assertion });
    return verified.ok ? RA.ok(undefined) : RA.err(verified.err);
  },
});

export const VerifyIdentityUseCase = { create } as const;
