import type { Instant } from '../../domain/instant/instant.ts';
import { RecoveryCode, RecoveryCodeId, RecoveryCodeSet } from '../../domain/recoveryCode/recoveryCode.ts';
import type { UserId } from '../../domain/user/userId.ts';

export const issueRecoveryCodes = (now: Instant, userId: UserId) =>
  RecoveryCodeSet.issue(now)(
    userId,
    Array.from({ length: RecoveryCode.setSize }, () => ({
      codeId: RecoveryCodeId.orThrow(crypto.randomUUID()),
      random: crypto.getRandomValues(new Uint8Array(RecoveryCode.randomLength)),
    })),
  );
