import { RA } from '@iwasa-kosui/result';
import { sql } from 'drizzle-orm';

import type { AccessTokenIssuedStore } from '../../../domain/oauth/accessToken.ts';
import { Scope } from '../../../domain/oauth/scope.ts';
import type { IoriD1Db } from '../client.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { fromD1 } from '../query.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, oauthAccessTokensTable, oauthAuthorizationCodesTable } from '../schema.ts';
import { toDomainEventRow } from './rows.ts';

export const createD1AccessTokenIssuedStore = (db: IoriD1Db): AccessTokenIssuedStore => ({
  store: (event) =>
    RA.flow(
      fromD1(async () => {
        const token = event.aggregateState;
        const guard = token.authorizationCodeHash === null
          ? sql`true`
          : sql`exists (select 1 from ${oauthAuthorizationCodesTable} where ${oauthAuthorizationCodesTable.codeHash} = ${token.authorizationCodeHash})`;
        const [saved] = await runBatchChanges(db, [
          guardedInsert(db, oauthAccessTokensTable, {
            id: token.id,
            tokenHash: token.tokenHash,
            applicationId: token.applicationId,
            userId: token.userId,
            authorizationCodeHash: token.authorizationCodeHash,
            scopes: Scope.serialize(token.scopes),
            createdAt: new Date(token.createdAt),
            revokedAt: token.revokedAt === null ? null : new Date(token.revokedAt),
            lastUsedAt: token.lastUsedAt === null ? null : new Date(token.lastUsedAt),
          }, guard),
          guardedInsert(db, domainEventsTable, toDomainEventRow(event), guard),
        ]);
        return saved === 1;
      }),
      RA.mapErr((error): never => {
        throw error;
      }),
    ),
});
