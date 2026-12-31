import { RA } from '@iwasa-kosui/result';
import { and, eq, sql } from 'drizzle-orm';

import type { PasskeyRegisteredStore } from '../../../domain/passkey/passkeyCredential.ts';
import { SessionExpiredError } from '../../../domain/session/session.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import {
  domainEventsTable,
  passkeyCredentialsTable,
  recoveryRegistrationGrantsTable,
  sessionsTable,
  webauthnChallengesTable,
} from '../schema.ts';

export const createD1PasskeyRegisteredStore = (db: IoriD1Db): PasskeyRegisteredStore => ({
  store: async ({ registered, registeredBy }) => {
    const credential = registered.aggregateState;
    const guard =
      sql`exists (select 1 from ${sessionsTable} where ${sessionsTable.sessionId} = ${registeredBy} and ${sessionsTable.userId} = ${credential.userId})`;
    const [saved] = await runBatchChanges(db, [
      guardedInsert(db, passkeyCredentialsTable, {
        ...credential,
        transports: JSON.stringify(credential.transports),
        createdAt: new Date(credential.createdAt),
        lastUsedAt: credential.lastUsedAt === null ? null : new Date(credential.lastUsedAt),
      }, guard),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(registered), guard),
      // 復旧の許可で発行した別の登録チャレンジを使えなくする。許可の行を消す前に実行する
      db.delete(webauthnChallengesTable).where(and(
        eq(webauthnChallengesTable.userId, credential.userId),
        eq(webauthnChallengesTable.purpose, 'registration'),
        sql`exists (select 1 from ${recoveryRegistrationGrantsTable} where ${recoveryRegistrationGrantsTable.userId} = ${credential.userId})`,
        guard,
      )),
      db.delete(recoveryRegistrationGrantsTable)
        .where(and(eq(recoveryRegistrationGrantsTable.userId, credential.userId), guard)),
    ]);
    return saved === 1 ? RA.ok(undefined) : RA.err(SessionExpiredError.create(registeredBy));
  },
});
