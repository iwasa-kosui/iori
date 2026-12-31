import { RA } from '@iwasa-kosui/result';
import { eq } from 'drizzle-orm';

import { Relay, type RelaySubscriptionRequestedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { domainEventsTable, relaysTable } from '../schema.ts';

export const createD1RelaySubscriptionRequestedStore = (
  db: IoriD1Db,
): RelaySubscriptionRequestedStore => ({
  store: async (...events) => {
    for (const event of events) {
      const { lastUnsubscribedAt, ...state } = event.aggregateState;
      const row = {
        ...state,
        createdAt: new Date(state.createdAt),
        acceptedAt: null,
        lastUnsubscribedAt: lastUnsubscribedAt === null ? null : new Date(lastUnsubscribedAt),
        undoSentAt: null,
      };
      await db.batch([
        db.insert(relaysTable).values(row).onConflictDoUpdate({
          target: relaysTable.relayId,
          set: row,
          setWhere: eq(relaysTable.status, Relay.Status.Unsubscribed),
        }),
        db.insert(domainEventsTable).values(toD1DomainEventRow(event)),
      ]);
    }
    return RA.ok(undefined);
  },
});
