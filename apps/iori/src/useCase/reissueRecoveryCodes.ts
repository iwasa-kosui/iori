import { RA } from '@iwasa-kosui/result';

import {
  AccountAuthentication,
  type AccountAuthenticationResolver,
  type PasswordAlreadySetError,
  type RecoveryCodesReissuedStore,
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

export type ReissueRecoveryCodesUseCase = UseCase<Input, Ok, InvalidPasskeyProofError | PasswordAlreadySetError>;

export type ReissueRecoveryCodesDeps = Readonly<{
  verifyPasskeyReauthentication: VerifyPasskeyReauthenticationUseCase;
  accountAuthenticationResolver: AccountAuthenticationResolver;
  recoveryCodesReissuedStore: RecoveryCodesReissuedStore;
}>;

const create = ({
  verifyPasskeyReauthentication,
  accountAuthenticationResolver,
  recoveryCodesReissuedStore,
}: ReissueRecoveryCodesDeps): ReissueRecoveryCodesUseCase => ({
  run: async ({ userId, sessionId, assertion }) => {
    const proof = await verifyPasskeyReauthentication.run({ userId, purpose: 'reissueRecoveryCodes', assertion });
    if (!proof.ok) return RA.err(proof.err);
    const account = AccountAuthentication.requirePasskeyOnly(
      (await accountAuthenticationResolver.resolve(userId)).val,
    );
    if (!account.ok) return RA.err(account.err);
    const issued = await issueRecoveryCodes(Instant.now(), account.val.userId);
    const stored = await recoveryCodesReissuedStore.store({
      issued: issued.event,
      recoveryCodes: issued.stored,
      provenBy: proof.val.credentialId,
      keptSessionId: sessionId,
    });
    return stored.ok ? RA.ok({ recoveryCodes: issued.codes, issuedAt: issued.issuedAt }) : RA.err(stored.err);
  },
});

export const ReissueRecoveryCodesUseCase = { create } as const;
