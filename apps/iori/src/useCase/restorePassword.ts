import { RA } from '@iwasa-kosui/result';

import {
  AccountAuthentication,
  type AccountAuthenticationResolver,
  type PasswordAlreadySetError,
  type PasswordRestoredStore,
} from '../domain/authentication/accountAuthentication.ts';
import type { InvalidPasskeyProofError } from '../domain/authentication/passkeyProof.ts';
import { Instant } from '../domain/instant/instant.ts';
import type { Argon2idDerive } from '../domain/password/argon2idDerive.ts';
import { Password } from '../domain/password/password.ts';
import type { UserId } from '../domain/user/userId.ts';
import type { UseCase } from './useCase.ts';
import type { PasskeyAssertion, VerifyPasskeyReauthenticationUseCase } from './verifyPasskeyReauthentication.ts';

type Input = Readonly<{ userId: UserId; password: Password; assertion: PasskeyAssertion }>;

export type RestorePasswordUseCase = UseCase<Input, void, InvalidPasskeyProofError | PasswordAlreadySetError>;

export type RestorePasswordDeps = Readonly<{
  verifyPasskeyReauthentication: VerifyPasskeyReauthenticationUseCase;
  accountAuthenticationResolver: AccountAuthenticationResolver;
  passwordRestoredStore: PasswordRestoredStore;
  argon2idDerive: Argon2idDerive;
}>;

const create = ({
  verifyPasskeyReauthentication,
  accountAuthenticationResolver,
  passwordRestoredStore,
  argon2idDerive,
}: RestorePasswordDeps): RestorePasswordUseCase => ({
  run: async ({ userId, password, assertion }) => {
    const proof = await verifyPasskeyReauthentication.run({ userId, purpose: 'restorePassword', assertion });
    if (!proof.ok) return RA.err(proof.err);
    const account = AccountAuthentication.requirePasskeyOnly(
      (await accountAuthenticationResolver.resolve(userId)).val,
    );
    if (!account.ok) return RA.err(account.err);
    const hashedPassword = await Password.hashPassword(argon2idDerive)(password);
    return passwordRestoredStore.store({
      restored: AccountAuthentication.restorePassword(Instant.now())(account.val, proof.val),
      hashedPassword,
      provenBy: proof.val.credentialId,
    });
  },
});

export const RestorePasswordUseCase = { create } as const;
