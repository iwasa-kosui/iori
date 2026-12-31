import { RA } from '@iwasa-kosui/result';
import { sql } from 'drizzle-orm';

import { RecoveryAttemptCount, type RecoveryAttemptReserver } from '../../../domain/recoveryCode/recoverySignIn.ts';
import type { IoriD1Db } from '../client.ts';
import { recoveryCodeStatesTable } from '../schema.ts';

/** 1文で数えて返すので、並行した試行も漏れなく数える */
export const createD1RecoveryAttemptReserver = (db: IoriD1Db): RecoveryAttemptReserver => ({
  reserve: async ({ userId, now, windowStartedAfter }) => {
    const expired = sql`${recoveryCodeStatesTable.attemptWindowStartedAt} <= ${windowStartedAfter}`;
    const [row] = await db.insert(recoveryCodeStatesTable)
      .values({ userId, attemptWindowStartedAt: new Date(now), attemptCount: 1, lastUsedAt: null })
      .onConflictDoUpdate({
        target: recoveryCodeStatesTable.userId,
        set: {
          attemptCount: sql`case when ${expired} then 1 else ${recoveryCodeStatesTable.attemptCount} + 1 end`,
          attemptWindowStartedAt:
            sql`case when ${expired} then ${now} else ${recoveryCodeStatesTable.attemptWindowStartedAt} end`,
        },
      })
      .returning({ attemptCount: recoveryCodeStatesTable.attemptCount });
    return RA.ok(RecoveryAttemptCount.orThrow(row!.attemptCount));
  },
});
