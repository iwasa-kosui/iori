import { RA } from '@iwasa-kosui/result';

import type { AuthorizationCodeIssuedStore } from '../../../domain/oauth/authorizationCode.ts';
import { Scope } from '../../../domain/oauth/scope.ts';
import { SessionExpiredError } from '../../../domain/session/session.ts';
import { sessionOwnedBy } from '../authentication/signInMethodGuards.ts';
import type { IoriD1Db } from '../client.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, oauthAuthorizationCodesTable } from '../schema.ts';
import { toDomainEventRow } from './rows.ts';

export const createD1AuthorizationCodeIssuedStore = (db: IoriD1Db): AuthorizationCodeIssuedStore => ({
  store: async ({ issued, issuedBy }) => {
    const code = issued.aggregateState;
    const guard = sessionOwnedBy(code.userId, issuedBy);
    const [saved] = await runBatchChanges(db, [
      guardedInsert(db, oauthAuthorizationCodesTable, {
        codeHash: code.codeHash,
        applicationId: code.applicationId,
        userId: code.userId,
        redirectUri: code.redirectUri,
        scopes: Scope.serialize(code.scopes),
        codeChallenge: code.codeChallenge,
        codeChallengeMethod: code.codeChallengeMethod,
        expiresAt: new Date(code.expiresAt),
        consumedAt: code.consumedAt === null ? null : new Date(code.consumedAt),
        createdAt: new Date(code.createdAt),
      }, guard),
      guardedInsert(db, domainEventsTable, toDomainEventRow(issued), guard),
    ]);
    return saved === 1 ? RA.ok(undefined) : RA.err(SessionExpiredError.create(issuedBy));
  },
});
