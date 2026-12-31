import { RA } from '@iwasa-kosui/result';
import { and, eq, sql } from 'drizzle-orm';

import type { PasskeyRegisteredStore } from '../../../domain/passkey/passkeyCredential.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import {
  domainEventsTable,
  passkeyCredentialsTable,
  recoveryRegistrationGrantsTable,
  webauthnChallengesTable,
} from '../schema.ts';

export const createD1PasskeyRegisteredStore = (db: IoriD1Db): PasskeyRegisteredStore => ({
  store: async (event) => {
    const credential = event.aggregateState;
    await db.batch([
      db.insert(passkeyCredentialsTable).values({
        ...credential,
        transports: JSON.stringify(credential.transports),
        createdAt: new Date(credential.createdAt),
        lastUsedAt: credential.lastUsedAt === null ? null : new Date(credential.lastUsedAt),
      }),
      db.insert(domainEventsTable).values(toD1DomainEventRow(event)),
      // 復旧の許可で発行した別の登録チャレンジを使えなくする。許可の行を消す前に実行する
      db.delete(webauthnChallengesTable).where(and(
        eq(webauthnChallengesTable.userId, credential.userId),
        eq(webauthnChallengesTable.purpose, 'registration'),
        sql`exists (select 1 from ${recoveryRegistrationGrantsTable} where ${recoveryRegistrationGrantsTable.userId} = ${credential.userId})`,
      )),
      db.delete(recoveryRegistrationGrantsTable).where(eq(recoveryRegistrationGrantsTable.userId, credential.userId)),
    ]);
    return RA.ok(undefined);
  },
});
