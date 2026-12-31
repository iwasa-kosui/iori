import { RA } from '@iwasa-kosui/result';
import { eq, getTableColumns } from 'drizzle-orm';

import { Instant } from '../../../domain/instant/instant.ts';
import type { RecoveryRegistrationGrantResolver } from '../../../domain/recoveryCode/recoverySignIn.ts';
import { SessionId } from '../../../domain/session/sessionId.ts';
import { UserId } from '../../../domain/user/userId.ts';
import type { IoriD1Db } from '../client.ts';
import { recoveryRegistrationGrantsTable, sessionsTable } from '../schema.ts';

export const createD1RecoveryRegistrationGrantResolver = (db: IoriD1Db): RecoveryRegistrationGrantResolver => ({
  resolve: async (sessionId) => {
    const [row] = await db.select(getTableColumns(recoveryRegistrationGrantsTable))
      .from(recoveryRegistrationGrantsTable)
      .innerJoin(sessionsTable, eq(sessionsTable.sessionId, recoveryRegistrationGrantsTable.sessionId))
      .where(eq(recoveryRegistrationGrantsTable.sessionId, sessionId)).limit(1);
    return RA.ok(
      row === undefined ? undefined : {
        sessionId: SessionId.orThrow(row.sessionId),
        userId: UserId.orThrow(row.userId),
        expiresAt: Instant.orThrow(row.expiresAt.getTime()),
      },
    );
  },
});
