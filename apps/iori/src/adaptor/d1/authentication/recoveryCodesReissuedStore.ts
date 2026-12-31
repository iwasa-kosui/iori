import { RA } from '@iwasa-kosui/result';
import { and, eq, sql } from 'drizzle-orm';

import {
  PasswordAlreadySetError,
  type RecoveryCodesReissuedStore,
} from '../../../domain/authentication/accountAuthentication.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, recoveryCodesTable } from '../schema.ts';
import { recoveryCodeInserts } from './recoveryCodeRows.ts';
import { passkeyOwnedBy, passwordExists } from './signInMethodGuards.ts';

export const createD1RecoveryCodesReissuedStore = (db: IoriD1Db): RecoveryCodesReissuedStore => ({
  store: async ({ issued, recoveryCodes, provenBy }) => {
    const { userId } = issued.eventPayload;
    const guard = sql`not ${passwordExists(userId)} and ${passkeyOwnedBy(userId, provenBy)}`;
    const changes = await runBatchChanges(db, [
      db.delete(recoveryCodesTable).where(and(eq(recoveryCodesTable.userId, userId), guard)),
      ...recoveryCodeInserts(db, recoveryCodes, guard),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(issued), guard),
    ]);
    return changes.at(-1) === 1 ? RA.ok(undefined) : RA.err(PasswordAlreadySetError.create());
  },
});
