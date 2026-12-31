import { RA } from '@iwasa-kosui/result';
import { type SQL, sql } from 'drizzle-orm';

import {
  type PushSubscriptionCreatedStore,
  type PushSubscriptionCredential,
  PushSubscriptionCredentialRevokedError,
} from '../../../domain/pushSubscription/pushSubscription.ts';
import type { UserId } from '../../../domain/user/userId.ts';
import { sessionOwnedBy } from '../authentication/signInMethodGuards.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { guardedInsert } from '../guardedInsert.ts';
import { runBatchChanges } from '../runBatch.ts';
import { domainEventsTable, oauthAccessTokensTable, pushSubscriptionsTable } from '../schema.ts';

const credentialIsValid = (userId: UserId, credential: PushSubscriptionCredential): SQL => {
  switch (credential.kind) {
    case 'session':
      return sessionOwnedBy(userId, credential.sessionId);
    case 'accessToken':
      return sql`exists (select 1 from ${oauthAccessTokensTable} where ${oauthAccessTokensTable.id} = ${credential.accessTokenId} and ${oauthAccessTokensTable.userId} = ${userId} and ${oauthAccessTokensTable.revokedAt} is null)`;
  }
};

export const createD1PushSubscriptionCreatedStore = (db: IoriD1Db): PushSubscriptionCreatedStore => ({
  store: async ({ created, credential }) => {
    const guard = credentialIsValid(created.aggregateState.userId, credential);
    const [saved] = await runBatchChanges(db, [
      guardedInsert(db, pushSubscriptionsTable, {
        ...created.aggregateState,
        createdAt: new Date(created.occurredAt),
      }, guard),
      guardedInsert(db, domainEventsTable, toD1DomainEventRow(created), guard),
    ]);
    return saved === 1 ? RA.ok(undefined) : RA.err(PushSubscriptionCredentialRevokedError.create());
  },
});
