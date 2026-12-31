import { RA } from '@iwasa-kosui/result';
import { and, eq, ne, sql } from 'drizzle-orm';

import {
  PasswordAlreadySetError,
  type RecoveryCodesReissuedStore,
} from '../../../domain/authentication/accountAuthentication.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import {
  domainEventsTable,
  oauthAccessTokensTable,
  oauthAuthorizationCodesTable,
  pushSubscriptionsTable,
  recoveryCodesTable,
  recoveryRegistrationGrantsTable,
  sessionsTable,
  webauthnChallengesTable,
} from '../schema.ts';
import { recoveryCodeInserts } from './recoveryCodeRows.ts';
import { passkeyOwnedBy, passwordExists } from './signInMethodGuards.ts';

export const createD1RecoveryCodesReissuedStore = (db: IoriD1Db): RecoveryCodesReissuedStore => ({
  store: async ({ issued, recoveryCodes, provenBy, keptSessionId }) => {
    const { userId } = issued.eventPayload;
    const guard = sql`not ${passwordExists(userId)} and ${passkeyOwnedBy(userId, provenBy)}`;
    const changes = await runBatchChanges(db, [
      db.delete(recoveryCodesTable).where(and(eq(recoveryCodesTable.userId, userId), guard)),
      ...recoveryCodeInserts(db, recoveryCodes, guard),
      db.delete(sessionsTable)
        .where(and(eq(sessionsTable.userId, userId), ne(sessionsTable.sessionId, keptSessionId), guard)),
      db.delete(webauthnChallengesTable).where(and(
        eq(webauthnChallengesTable.userId, userId),
        eq(webauthnChallengesTable.purpose, 'registration'),
        guard,
      )),
      db.delete(recoveryRegistrationGrantsTable)
        .where(and(eq(recoveryRegistrationGrantsTable.userId, userId), guard)),
      // 盗まれたコードのセッションから、アプリの連携や通知の購読を追加できるため
      db.delete(oauthAccessTokensTable).where(and(eq(oauthAccessTokensTable.userId, userId), guard)),
      db.delete(oauthAuthorizationCodesTable).where(and(eq(oauthAuthorizationCodesTable.userId, userId), guard)),
      db.delete(pushSubscriptionsTable).where(and(eq(pushSubscriptionsTable.userId, userId), guard)),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(issued), guard),
    ]);
    return changes.at(-1) === 1 ? RA.ok(undefined) : RA.err(PasswordAlreadySetError.create());
  },
});
