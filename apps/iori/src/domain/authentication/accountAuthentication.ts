import { err, ok, type RA, type Result } from '@iwasa-kosui/result';
import { z } from 'zod/v4';

import { Schema } from '../../helper/schema.ts';
import type { Agg } from '../aggregate/index.ts';
import type { Instant } from '../instant/instant.ts';
import type { PasskeyCredentialId } from '../passkey/passkeyCredentialId.ts';
import type { HashedPassword } from '../password/password.ts';
import { UserPassword, type UserPasswordRemoved, type UserPasswordRestored } from '../password/userPassword.ts';
import type { RecoveryCodeCount, RecoveryCodesIssued, StoredRecoveryCode } from '../recoveryCode/recoveryCode.ts';
import type { RecoveryRegistrationGrant } from '../recoveryCode/recoverySignIn.ts';
import type { SessionId } from '../session/sessionId.ts';
import type { UserId } from '../user/userId.ts';
import type { PasskeyProof } from './passkeyProof.ts';

const PasskeyCountSym = Symbol('PasskeyCount');
const passkeyCountZodType = z.number().int().nonnegative().brand(PasskeyCountSym).describe('PasskeyCount');
export type PasskeyCount = z.output<typeof passkeyCountZodType>;
export const PasskeyCount = Schema.create<PasskeyCount, number>(passkeyCountZodType);

export type AccountWithPassword = Readonly<{
  kind: 'withPassword';
  userId: UserId;
  passkeyCount: PasskeyCount;
}>;
export type PasskeyOnlyAccount = Readonly<{
  kind: 'passkeyOnly';
  userId: UserId;
  passkeyCount: PasskeyCount;
}>;
/** AI エージェントの bot のように、ログインする手段を持たないアカウント */
export type AccountWithoutSignInMethod = Readonly<{
  kind: 'noSignInMethod';
  userId: UserId;
}>;
export type AccountAuthentication = AccountWithPassword | PasskeyOnlyAccount | AccountWithoutSignInMethod;

export type PasswordNotSetError = Readonly<{ type: 'PasswordNotSetError'; message: string }>;
export const PasswordNotSetError = {
  create: (): PasswordNotSetError => ({ type: 'PasswordNotSetError', message: 'The password is not set.' }),
} as const;

export type PasswordAlreadySetError = Readonly<{ type: 'PasswordAlreadySetError'; message: string }>;
export const PasswordAlreadySetError = {
  create: (): PasswordAlreadySetError => ({ type: 'PasswordAlreadySetError', message: 'The password is already set.' }),
} as const;

export type PasskeyRequiredError = Readonly<{ type: 'PasskeyRequiredError'; message: string }>;
export const PasskeyRequiredError = {
  create: (): PasskeyRequiredError => ({ type: 'PasskeyRequiredError', message: 'A passkey is required.' }),
} as const;

export type LastPasskeyError = Readonly<{ type: 'LastPasskeyError'; message: string }>;
export const LastPasskeyError = {
  create: (): LastPasskeyError => ({
    type: 'LastPasskeyError',
    message: 'The last passkey of an account without a password cannot be deleted.',
  }),
} as const;

const of = (
  { userId, password, passkeyCount }: Readonly<{
    userId: UserId;
    password: Pick<UserPassword, 'userId'> | undefined;
    passkeyCount: PasskeyCount;
  }>,
): AccountAuthentication => {
  if (password !== undefined) return { kind: 'withPassword', userId, passkeyCount };
  return passkeyCount > 0 ? { kind: 'passkeyOnly', userId, passkeyCount } : { kind: 'noSignInMethod', userId };
};

const requirePassword = (account: AccountAuthentication): Result<AccountWithPassword, PasswordNotSetError> =>
  account.kind === 'withPassword' ? ok(account) : err(PasswordNotSetError.create());

const requirePasskeyOnly = (account: AccountAuthentication): Result<PasskeyOnlyAccount, PasswordAlreadySetError> =>
  account.kind === 'passkeyOnly' ? ok(account) : err(PasswordAlreadySetError.create());

const removePassword = (now: Instant) =>
(
  account: AccountWithPassword,
  proof: PasskeyProof<'removePassword'>,
): Result<UserPasswordRemoved, PasskeyRequiredError> =>
  account.passkeyCount > 0 && proof.userId === account.userId
    ? ok(UserPassword.removed(now)(account.userId))
    : err(PasskeyRequiredError.create());

const restorePassword = (now: Instant) =>
(
  account: PasskeyOnlyAccount,
  _proof: PasskeyProof<'restorePassword'>,
): UserPasswordRestored => UserPassword.restored(now)(account.userId);

const passkeyDeletion = (account: AccountAuthentication): Result<void, LastPasskeyError> =>
  account.kind === 'passkeyOnly' && account.passkeyCount <= 1 ? err(LastPasskeyError.create()) : ok(undefined);

/** 画面に出す操作の可否と、本人確認の方法 */
const describe = (
  account: AccountAuthentication,
  activeGrant: RecoveryRegistrationGrant | undefined,
  remainingRecoveryCodes: RecoveryCodeCount,
) => {
  const hasPassword = account.kind === 'withPassword';
  const passkeyCount = account.kind === 'noSignInMethod' ? 0 : account.passkeyCount;
  return {
    password: hasPassword ? 'set' as const : 'unset' as const,
    passwordRemoval: !hasPassword
      ? 'unavailable' as const
      : passkeyCount > 0
      ? 'available' as const
      : 'needsPasskey' as const,
    passkeyDeletion: passkeyDeletion(account).ok ? 'allowed' as const : 'lastPasskey' as const,
    identityProof: hasPassword ? 'password' as const : 'passkey' as const,
    registrationProof: activeGrant !== undefined
      ? 'recovery' as const
      : hasPassword
      ? 'password' as const
      : 'passkey' as const,
    recoverySignIn: account.kind === 'passkeyOnly' && activeGrant === undefined && remainingRecoveryCodes > 0
      ? 'available' as const
      : 'unavailable' as const,
    suggestsAnotherPasskey: passkeyCount === 1,
  };
};

export type SignInMethodView = ReturnType<typeof describe>;

export const AccountAuthentication = {
  of,
  requirePassword,
  requirePasskeyOnly,
  removePassword,
  restorePassword,
  passkeyDeletion,
  describe,
} as const;

export type AccountAuthenticationResolver = Agg.Resolver<UserId, AccountAuthentication>;

/** 保存の時点でも条件を確かめ、並行した操作でパスワードもパスキーも無い状態を作らない */
export type PasswordRemovedStore = Readonly<{
  store: (
    removal: Readonly<{
      removed: UserPasswordRemoved;
      issued: RecoveryCodesIssued;
      recoveryCodes: ReadonlyArray<StoredRecoveryCode>;
      provenBy: PasskeyCredentialId;
      keptSessionId: SessionId;
    }>,
  ) => RA<void, PasskeyRequiredError | PasswordNotSetError>;
}>;

export type PasswordRestoredStore = Readonly<{
  store: (
    restoration: Readonly<{
      restored: UserPasswordRestored;
      hashedPassword: HashedPassword;
      provenBy: PasskeyCredentialId;
    }>,
  ) => RA<void, PasswordAlreadySetError>;
}>;

export type RecoveryCodesReissuedStore = Readonly<{
  store: (
    reissue: Readonly<{
      issued: RecoveryCodesIssued;
      recoveryCodes: ReadonlyArray<StoredRecoveryCode>;
      provenBy: PasskeyCredentialId;
      keptSessionId: SessionId;
    }>,
  ) => RA<void, PasswordAlreadySetError>;
}>;
