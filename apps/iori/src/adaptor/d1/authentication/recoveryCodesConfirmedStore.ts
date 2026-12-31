import { RA } from '@iwasa-kosui/result';
import { and, eq, sql } from 'drizzle-orm';

import {
  type RecoveryCodesConfirmedStore,
  RecoveryCodesReplacedError,
} from '../../../domain/recoveryCode/recoveryCode.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, recoveryCodesTable } from '../schema.ts';

export const createD1RecoveryCodesConfirmedStore = (db: IoriD1Db): RecoveryCodesConfirmedStore => ({
  store: async ({ confirmed, issuedAt }) => {
    const { userId } = confirmed.eventPayload;
    // 画面に出した組だけを確認済みにする
    const issuance = and(eq(recoveryCodesTable.userId, userId), eq(recoveryCodesTable.createdAt, new Date(issuedAt)))!;
    const guard = sql`exists (select 1 from ${recoveryCodesTable} where ${issuance})`;
    const changes = await runBatchChanges(db, [
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(confirmed), guard),
      db.update(recoveryCodesTable).set({ confirmedAt: new Date(confirmed.occurredAt) }).where(issuance),
    ]);
    return (changes.at(-1) ?? 0) > 0 ? RA.ok(undefined) : RA.err(RecoveryCodesReplacedError.create());
  },
});
