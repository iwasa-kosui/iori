import { RA } from '@iwasa-kosui/result';
import { eq, sql } from 'drizzle-orm';

import { LastPasskeyError } from '../../../domain/authentication/accountAuthentication.ts';
import type { PasskeyDeletedStore } from '../../../domain/passkey/passkeyCredential.ts';
import { passkeyOwnedBy, passwordExists } from '../authentication/signInMethodGuards.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, passkeyCredentialsTable } from '../schema.ts';

export const createD1PasskeyDeletedStore = (db: IoriD1Db): PasskeyDeletedStore => ({
  store: async (event) => {
    const { userId, credentialId } = event.eventPayload;
    // パスワードが無いアカウントの最後のパスキーは、並行した削除があっても残す
    const guard = sql`${passkeyOwnedBy(userId, credentialId)} and (${
      passwordExists(userId)
    } or (select count(*) from ${passkeyCredentialsTable} where ${passkeyCredentialsTable.userId} = ${userId}) > 1)`;
    const changes = await runBatchChanges(db, [
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(event), guard),
      db.delete(passkeyCredentialsTable)
        .where(sql`${eq(passkeyCredentialsTable.credentialId, credentialId)} and ${guard}`),
    ]);
    if (changes.at(-1) === 1) return RA.ok(undefined);
    const [remaining] = await db.select({ userId: passkeyCredentialsTable.userId }).from(passkeyCredentialsTable)
      .where(eq(passkeyCredentialsTable.credentialId, credentialId)).limit(1);
    return remaining === undefined ? RA.ok(undefined) : RA.err(LastPasskeyError.create());
  },
});
