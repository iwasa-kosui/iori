import { RA } from '@iwasa-kosui/result';
import { and, eq, sql } from 'drizzle-orm';

import {
  PasswordAlreadySetError,
  type PasswordRestoredStore,
} from '../../../domain/authentication/accountAuthentication.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import {
  domainEventsTable,
  recoveryCodesTable,
  recoveryRegistrationGrantsTable,
  userPasswordsTable,
  webauthnChallengesTable,
} from '../schema.ts';
import { passkeyOwnedBy, passwordExists } from './signInMethodGuards.ts';

export const createD1PasswordRestoredStore = (db: IoriD1Db): PasswordRestoredStore => ({
  store: async ({ restored, hashedPassword, provenBy }) => {
    const { userId } = restored.eventPayload;
    const guard = sql`not ${passwordExists(userId)} and ${passkeyOwnedBy(userId, provenBy)}`;
    const changes = await runBatchChanges(db, [
      db.delete(recoveryCodesTable).where(and(eq(recoveryCodesTable.userId, userId), guard)),
      db.delete(recoveryRegistrationGrantsTable)
        .where(and(eq(recoveryRegistrationGrantsTable.userId, userId), guard)),
      db.delete(webauthnChallengesTable).where(and(
        eq(webauthnChallengesTable.userId, userId),
        eq(webauthnChallengesTable.purpose, 'registration'),
        guard,
      )),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(restored), guard),
      guardedInsert(db, userPasswordsTable, { userId, ...hashedPassword }, guard),
    ]);
    return changes.at(-1) === 1 ? RA.ok(undefined) : RA.err(PasswordAlreadySetError.create());
  },
});
