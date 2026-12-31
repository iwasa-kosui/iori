import { RA } from '@iwasa-kosui/result';

import {
  AccountAuthentication,
  type AccountAuthenticationResolver,
  type SignInMethodView,
} from '../domain/authentication/accountAuthentication.ts';
import { Instant } from '../domain/instant/instant.ts';
import type { RecoveryCodeStatus, RecoveryCodeStatusResolver } from '../domain/recoveryCode/recoveryCode.ts';
import {
  RecoveryRegistrationGrant,
  type RecoveryRegistrationGrantResolver,
} from '../domain/recoveryCode/recoverySignIn.ts';
import type { SessionId } from '../domain/session/sessionId.ts';
import type { UserId } from '../domain/user/userId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{ userId: UserId; sessionId: SessionId }>;
type Ok = SignInMethodView & Readonly<{ recoveryCodes: RecoveryCodeStatus }>;

export type GetSignInMethodsUseCase = UseCase<Input, Ok, never>;

export type GetSignInMethodsDeps = Readonly<{
  accountAuthenticationResolver: AccountAuthenticationResolver;
  recoveryCodeStatusResolver: RecoveryCodeStatusResolver;
  recoveryRegistrationGrantResolver: RecoveryRegistrationGrantResolver;
}>;

const create = ({
  accountAuthenticationResolver,
  recoveryCodeStatusResolver,
  recoveryRegistrationGrantResolver,
}: GetSignInMethodsDeps): GetSignInMethodsUseCase => ({
  run: async ({ userId, sessionId }) => {
    const account = (await accountAuthenticationResolver.resolve(userId)).val;
    const recoveryCodes = (await recoveryCodeStatusResolver.resolve(userId)).val;
    const grant = (await recoveryRegistrationGrantResolver.resolve(sessionId)).val;
    const activeGrant = RecoveryRegistrationGrant.isActiveFor(grant, { sessionId, userId }, Instant.now())
      ? grant
      : undefined;
    return RA.ok({ ...AccountAuthentication.describe(account, activeGrant, recoveryCodes.remaining), recoveryCodes });
  },
});

export const GetSignInMethodsUseCase = { create } as const;
