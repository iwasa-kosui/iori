import type { SQL } from 'drizzle-orm';

import type { StoredRecoveryCode } from '../../../domain/recoveryCode/recoveryCode.ts';
import type { IoriD1Db } from '../client.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { recoveryCodesTable } from '../schema.ts';

export const recoveryCodeInserts = (db: IoriD1Db, codes: ReadonlyArray<StoredRecoveryCode>, guard: SQL) =>
  codes.map((code) =>
    guardedInsert(db, recoveryCodesTable, {
      codeId: code.codeId,
      userId: code.userId,
      codeHash: code.codeHash,
      createdAt: new Date(code.createdAt),
      usedAt: null,
      confirmedAt: null,
    }, guard)
  );
