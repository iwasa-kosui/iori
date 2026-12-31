import { RA } from '@iwasa-kosui/result';

import { Instant } from '../domain/instant/instant.ts';
import { RecoveryCode, RecoveryCodeSet } from '../domain/recoveryCode/recoveryCode.ts';
import {
  RecoveryAttemptPolicy,
  type RecoveryAttemptReserver,
  RecoveryRegistrationGrant,
  RecoverySignInRejectedError,
  type RecoverySignInStore,
} from '../domain/recoveryCode/recoverySignIn.ts';
import { Session } from '../domain/session/session.ts';
import type { SessionId } from '../domain/session/sessionId.ts';
import type { UserResolverByUsername } from '../domain/user/user.ts';
import type { UserId } from '../domain/user/userId.ts';
import { Username } from '../domain/user/username.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{ username: string; code: string }>;
type Ok = Readonly<{ sessionId: SessionId }>;

export type SignInWithRecoveryCodeUseCase = UseCase<Input, Ok, RecoverySignInRejectedError>;

export type SignInWithRecoveryCodeDeps = Readonly<{
  userResolverByUsername: UserResolverByUsername;
  recoveryAttemptReserver: RecoveryAttemptReserver;
  recoverySignInStore: RecoverySignInStore;
  onAttemptsExceeded: (userId: UserId) => void;
}>;

const create = ({
  userResolverByUsername,
  recoveryAttemptReserver,
  recoverySignInStore,
  onAttemptsExceeded,
}: SignInWithRecoveryCodeDeps): SignInWithRecoveryCodeUseCase => ({
  // 利用者の有無とコードの誤りが処理時間から分からないように、どの場合も同じ順に問い合わせる
  run: async (input) => {
    const now = Instant.now();
    const username = Username.parse(input.username);
    const found = username.ok ? (await userResolverByUsername.resolve(username.val)).val : undefined;
    const userId = found?.id ?? RecoveryAttemptPolicy.unknownUserId;
    const attempts = (await recoveryAttemptReserver.reserve({
      userId,
      now,
      windowStartedAfter: RecoveryAttemptPolicy.windowStartedAfter(now),
    })).val;
    if (RecoveryAttemptPolicy.crossesLimit(attempts)) onAttemptsExceeded(userId);
    const code = RecoveryCode.parse(input.code);
    const codeHash = await RecoveryCode.hash(
      code.ok ? code.val : RecoveryCode.fromRandom(new Uint8Array(RecoveryCode.randomLength)),
    );
    const target = code.ok ? userId : RecoveryAttemptPolicy.unknownUserId;
    const sessionStarted = Session.startSession(now)({
      userId: target,
      expires: Instant.addDuration(now, 1000 * 60 * 60 * 24 * 7), // 7 days
    });
    const { sessionId } = sessionStarted.aggregateState;
    const stored = await recoverySignInStore.store({
      codeHash,
      used: RecoveryCodeSet.used(now)(target),
      sessionStarted,
      grant: RecoveryRegistrationGrant.issue(now)({ sessionId, userId: target }),
    });
    return stored.ok ? RA.ok({ sessionId }) : RA.err(RecoverySignInRejectedError.create());
  },
});

export const SignInWithRecoveryCodeUseCase = { create } as const;
