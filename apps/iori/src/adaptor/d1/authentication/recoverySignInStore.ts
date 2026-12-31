import { RA } from '@iwasa-kosui/result';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';

import { RecoverySignInRejectedError, type RecoverySignInStore } from '../../../domain/recoveryCode/recoverySignIn.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import {
  domainEventsTable,
  recoveryCodesTable,
  recoveryCodeStatesTable,
  recoveryRegistrationGrantsTable,
  sessionsTable,
} from '../schema.ts';

export const createD1RecoverySignInStore = (db: IoriD1Db): RecoverySignInStore => ({
  store: async ({ codeHash, used, sessionStarted, grant }) => {
    const { userId } = used.eventPayload;
    const matching = and(
      eq(recoveryCodesTable.userId, userId),
      eq(recoveryCodesTable.codeHash, codeHash),
      isNull(recoveryCodesTable.usedAt),
    )!;
    const guard = sql`exists (select 1 from ${recoveryCodesTable} where ${matching})`;
    const session = sessionStarted.aggregateState;
    const usedAt = new Date(used.occurredAt);
    // ほかの文はコードが未使用であることを条件にするので、使用済みにする文を最後に置く
    const changes = await runBatchChanges(db, [
      db.delete(recoveryRegistrationGrantsTable).where(lte(recoveryRegistrationGrantsTable.expiresAt, usedAt)),
      guardedInsert(db, sessionsTable, {
        sessionId: session.sessionId,
        userId: session.userId,
        expires: new Date(session.expires),
      }, guard),
      guardedInsert(db, recoveryRegistrationGrantsTable, {
        sessionId: grant.sessionId,
        userId: grant.userId,
        expiresAt: new Date(grant.expiresAt),
      }, guard),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(sessionStarted), guard),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(used), guard),
      db.update(recoveryCodeStatesTable).set({ attemptCount: 0, lastUsedAt: usedAt })
        .where(and(eq(recoveryCodeStatesTable.userId, userId), guard)),
      db.update(recoveryCodesTable).set({ usedAt }).where(matching),
    ]);
    return changes.at(-1) === 1 ? RA.ok(undefined) : RA.err(RecoverySignInRejectedError.create());
  },
});
