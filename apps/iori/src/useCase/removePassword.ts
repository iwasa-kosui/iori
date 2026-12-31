import { RA } from '@iwasa-kosui/result';

import {
  AccountAuthentication,
  type AccountAuthenticationResolver,
  type PasskeyRequiredError,
  type PasswordNotSetError,
  type PasswordRemovedStore,
} from '../domain/authentication/accountAuthentication.ts';
import type { InvalidPasskeyProofError } from '../domain/authentication/passkeyProof.ts';
import { Instant } from '../domain/instant/instant.ts';
import type { FormattedRecoveryCode } from '../domain/recoveryCode/recoveryCode.ts';
import type { SessionId } from '../domain/session/sessionId.ts';
import type { UserId } from '../domain/user/userId.ts';
import { issueRecoveryCodes } from './helper/issueRecoveryCodes.ts';
import type { UseCase } from './useCase.ts';
import type { PasskeyAssertion, VerifyPasskeyReauthenticationUseCase } from './verifyPasskeyReauthentication.ts';

type Input = Readonly<{ userId: UserId; sessionId: SessionId; assertion: PasskeyAssertion }>;
type Ok = Readonly<{ recoveryCodes: ReadonlyArray<FormattedRecoveryCode>; issuedAt: Instant }>;

export type RemovePasswordUseCase = UseCase<
  Input,
  Ok,
  InvalidPasskeyProofError | PasswordNotSetError | PasskeyRequiredError
>;

export type RemovePasswordDeps = Readonly<{
  verifyPasskeyReauthentication: VerifyPasskeyReauthenticationUseCase;
  accountAuthenticationResolver: AccountAuthenticationResolver;
  passwordRemovedStore: PasswordRemovedStore;
}>;

const create = ({
  verifyPasskeyReauthentication,
  accountAuthenticationResolver,
  passwordRemovedStore,
}: RemovePasswordDeps): RemovePasswordUseCase => ({
  run: async ({ userId, sessionId, assertion }) => {
    const proof = await verifyPasskeyReauthentication.run({ userId, purpose: 'removePassword', assertion });
    if (!proof.ok) return RA.err(proof.err);
    const account = AccountAuthentication.requirePassword((await accountAuthenticationResolver.resolve(userId)).val);
    if (!account.ok) return RA.err(account.err);
    const now = Instant.now();
    const removed = AccountAuthentication.removePassword(now)(account.val, proof.val);
    if (!removed.ok) return RA.err(removed.err);
    const issued = await issueRecoveryCodes(now, userId);
    const stored = await passwordRemovedStore.store({
      removed: removed.val,
      issued: issued.event,
      recoveryCodes: issued.stored,
      provenBy: proof.val.credentialId,
      keptSessionId: sessionId,
    });
    return stored.ok ? RA.ok({ recoveryCodes: issued.codes, issuedAt: issued.issuedAt }) : RA.err(stored.err);
  },
});

export const RemovePasswordUseCase = { create } as const;
