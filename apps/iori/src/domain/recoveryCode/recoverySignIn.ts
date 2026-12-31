import type { RA } from '@iwasa-kosui/result';
import { z } from 'zod/v4';

import { Schema } from '../../helper/schema.ts';
import type { Agg } from '../aggregate/index.ts';
import { Instant } from '../instant/instant.ts';
import type { SessionStarted } from '../session/session.ts';
import type { SessionId } from '../session/sessionId.ts';
import { UserId } from '../user/userId.ts';
import type { RecoveryCodeHash, RecoveryCodeUsed } from './recoveryCode.ts';

const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const GRANT_LIFETIME_MS = 10 * 60 * 1000;

const AttemptCountSym = Symbol('RecoveryAttemptCount');
const attemptCountZodType = z.number().int().positive().brand(AttemptCountSym).describe('RecoveryAttemptCount');
export type RecoveryAttemptCount = z.output<typeof attemptCountZodType>;
export const RecoveryAttemptCount = Schema.create<RecoveryAttemptCount, number>(attemptCountZodType);

export const RecoveryAttemptPolicy = {
  windowStartedAfter: (now: Instant): Instant => Instant.addDuration(now, -ATTEMPT_WINDOW_MS),
  // 他人の試行で本人が締め出されないように、上限は記録にだけ使う。超えた最初の1回だけを記録する
  crossesLimit: (count: RecoveryAttemptCount) => count === MAX_ATTEMPTS + 1,
  // 存在しない利用者でも同じ問い合わせを実行するための、どの利用者にも当たらない ID
  unknownUserId: UserId.orThrow('00000000-0000-0000-0000-000000000000'),
} as const;

/** 復旧コードでログインしたセッションに、パスキーの登録だけを追加の本人確認なしで許す */
export type RecoveryRegistrationGrant = Readonly<{
  sessionId: SessionId;
  userId: UserId;
  expiresAt: Instant;
}>;

const issue = (now: Instant) => (holder: Readonly<{ sessionId: SessionId; userId: UserId }>) => ({
  sessionId: holder.sessionId,
  userId: holder.userId,
  expiresAt: Instant.addDuration(now, GRANT_LIFETIME_MS),
});

const isActiveFor = (
  grant: RecoveryRegistrationGrant | undefined,
  holder: Readonly<{ sessionId: SessionId; userId: UserId }>,
  now: Instant,
) =>
  grant !== undefined
  && grant.sessionId === holder.sessionId
  && grant.userId === holder.userId
  && grant.expiresAt > now;

export const RecoveryRegistrationGrant = {
  issue,
  isActiveFor,
} as const;

export type RecoveryRegistrationGrantResolver = Agg.Resolver<SessionId, RecoveryRegistrationGrant | undefined>;

export type RecoverySignInRejectedError = Readonly<{
  type: 'RecoverySignInRejectedError';
  message: string;
}>;

export const RecoverySignInRejectedError = {
  create: (): RecoverySignInRejectedError => ({
    type: 'RecoverySignInRejectedError',
    message: 'Username or recovery code is invalid.',
  }),
} as const;

export type RecoveryAttemptReserver = Readonly<{
  reserve: (
    attempt: Readonly<{ userId: UserId; now: Instant; windowStartedAfter: Instant }>,
  ) => RA<RecoveryAttemptCount, never>;
}>;

export type RecoverySignInStore = Readonly<{
  store: (
    signIn: Readonly<{
      codeHash: RecoveryCodeHash;
      used: RecoveryCodeUsed;
      sessionStarted: SessionStarted;
      grant: RecoveryRegistrationGrant;
    }>,
  ) => RA<void, RecoverySignInRejectedError>;
}>;
