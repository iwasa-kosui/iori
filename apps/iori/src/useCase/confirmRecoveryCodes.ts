import { Instant } from '../domain/instant/instant.ts';
import {
  type RecoveryCodesConfirmedStore,
  RecoveryCodeSet,
  type RecoveryCodesReplacedError,
} from '../domain/recoveryCode/recoveryCode.ts';
import type { UserId } from '../domain/user/userId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{ userId: UserId; issuedAt: Instant }>;

export type ConfirmRecoveryCodesUseCase = UseCase<Input, void, RecoveryCodesReplacedError>;

export type ConfirmRecoveryCodesDeps = Readonly<{ recoveryCodesConfirmedStore: RecoveryCodesConfirmedStore }>;

const create = ({ recoveryCodesConfirmedStore }: ConfirmRecoveryCodesDeps): ConfirmRecoveryCodesUseCase => ({
  run: async ({ userId, issuedAt }) =>
    recoveryCodesConfirmedStore.store({ confirmed: RecoveryCodeSet.confirmed(Instant.now())(userId), issuedAt }),
});

export const ConfirmRecoveryCodesUseCase = { create } as const;
