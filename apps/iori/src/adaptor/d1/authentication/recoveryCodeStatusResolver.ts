import { RA } from '@iwasa-kosui/result';
import { and, count, eq, isNull } from 'drizzle-orm';

import { Instant } from '../../../domain/instant/instant.ts';
import {
  RecoveryCodeCount,
  RecoveryCodeStatus,
  type RecoveryCodeStatusResolver,
} from '../../../domain/recoveryCode/recoveryCode.ts';
import type { IoriD1Db } from '../client.ts';
import { recoveryCodesTable, recoveryCodeStatesTable } from '../schema.ts';

export const createD1RecoveryCodeStatusResolver = (db: IoriD1Db): RecoveryCodeStatusResolver => ({
  resolve: async (userId) => {
    const [unused] = await db.select({ count: count() }).from(recoveryCodesTable)
      .where(and(eq(recoveryCodesTable.userId, userId), isNull(recoveryCodesTable.usedAt)));
    const [unconfirmed] = await db.select({ count: count() }).from(recoveryCodesTable)
      .where(and(eq(recoveryCodesTable.userId, userId), isNull(recoveryCodesTable.confirmedAt)));
    const [state] = await db.select({ lastUsedAt: recoveryCodeStatesTable.lastUsedAt }).from(recoveryCodeStatesTable)
      .where(eq(recoveryCodeStatesTable.userId, userId)).limit(1);
    return RA.ok(RecoveryCodeStatus.of({
      remaining: RecoveryCodeCount.orThrow(unused?.count ?? 0),
      lastUsedAt: state?.lastUsedAt ? Instant.orThrow(state.lastUsedAt.getTime()) : null,
      unconfirmed: RecoveryCodeCount.orThrow(unconfirmed?.count ?? 0),
    }));
  },
});
