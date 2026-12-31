import { RA } from '@iwasa-kosui/result';
import { sql } from 'drizzle-orm';

import { PasswordNotSetError } from '../../../domain/authentication/accountAuthentication.ts';
import type { PasswordSessionStartedStore } from '../../../domain/password/userPassword.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, sessionsTable, userPasswordsTable } from '../schema.ts';

export const createD1PasswordSessionStartedStore = (db: IoriD1Db): PasswordSessionStartedStore => ({
  store: async (event, verified) => {
    const { sessionId, userId, expires } = event.aggregateState;
    const guard =
      sql`exists (select 1 from ${userPasswordsTable} where ${userPasswordsTable.userId} = ${verified.userId} and ${userPasswordsTable.tagHex} = ${verified.hashedPassword.tagHex})`;
    const changes = await runBatchChanges(db, [
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(event), guard),
      guardedInsert(db, sessionsTable, { sessionId, userId, expires: new Date(expires) }, guard),
    ]);
    return changes.at(-1) === 1 ? RA.ok(undefined) : RA.err(PasswordNotSetError.create());
  },
});
