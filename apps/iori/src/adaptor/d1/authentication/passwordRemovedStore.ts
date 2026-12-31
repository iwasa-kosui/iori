import { RA } from '@iwasa-kosui/result';
import { and, eq, ne, sql } from 'drizzle-orm';

import {
  PasskeyRequiredError,
  PasswordNotSetError,
  type PasswordRemovedStore,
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
  userPasswordsTable,
  webauthnChallengesTable,
} from '../schema.ts';
import { recoveryCodeInserts } from './recoveryCodeRows.ts';
import { passkeyOwnedBy, passwordExists } from './signInMethodGuards.ts';

export const createD1PasswordRemovedStore = (db: IoriD1Db): PasswordRemovedStore => ({
  store: async ({ removed, issued, recoveryCodes, provenBy, keptSessionId }) => {
    const { userId } = removed.eventPayload;
    const passkeyRemains = passkeyOwnedBy(userId, provenBy);
    const guard = sql`${passwordExists(userId)} and ${passkeyRemains}`;
    const withoutHash = JSON.stringify(removed.eventPayload);
    // 条件はパスワードの行を含むので、その行の削除をバッチの最後に置く
    const changes = await runBatchChanges(db, [
      db.delete(recoveryCodesTable).where(and(eq(recoveryCodesTable.userId, userId), guard)),
      ...recoveryCodeInserts(db, recoveryCodes, guard),
      db.delete(sessionsTable)
        .where(and(eq(sessionsTable.userId, userId), ne(sessionsTable.sessionId, keptSessionId), guard)),
      db.delete(webauthnChallengesTable).where(and(eq(webauthnChallengesTable.userId, userId), guard)),
      db.delete(oauthAccessTokensTable).where(and(eq(oauthAccessTokensTable.userId, userId), guard)),
      db.delete(oauthAuthorizationCodesTable).where(and(eq(oauthAuthorizationCodesTable.userId, userId), guard)),
      db.delete(pushSubscriptionsTable).where(and(eq(pushSubscriptionsTable.userId, userId), guard)),
      db.delete(recoveryRegistrationGrantsTable)
        .where(and(eq(recoveryRegistrationGrantsTable.userId, userId), guard)),
      db.update(domainEventsTable).set({ aggregateState: withoutHash, eventPayload: withoutHash })
        .where(and(
          eq(domainEventsTable.aggregateId, userId),
          eq(domainEventsTable.eventName, 'userPassword.set'),
          guard,
        )),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(removed), guard),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(issued), guard),
      db.delete(userPasswordsTable).where(and(eq(userPasswordsTable.userId, userId), passkeyRemains)),
    ]);
    if (changes.at(-1) === 1) return RA.ok(undefined);
    const [password] = await db.select({ userId: userPasswordsTable.userId }).from(userPasswordsTable)
      .where(eq(userPasswordsTable.userId, userId)).limit(1);
    return RA.err(password === undefined ? PasswordNotSetError.create() : PasskeyRequiredError.create());
  },
});
