import { RA } from '@iwasa-kosui/result';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { Relay, type RelaySubscriptionAcceptedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { domainEventsTable, relaysTable } from '../schema.ts';

export const createD1RelaySubscriptionAcceptedStore = (db: IoriD1Db): RelaySubscriptionAcceptedStore => ({
  store: async (event) => {
    const awaiting = and(
      eq(relaysTable.relayId, event.aggregateState.relayId),
      inArray(relaysTable.status, [Relay.Status.Pending, Relay.Status.Rejected]),
    );
    // 読み込んだ後に解除されたリレーは、承認済みに戻さない
    await db.batch([
      db.insert(domainEventsTable).select(sql`
        select ${event.eventId}, ${JSON.stringify(event.aggregateId)}, ${event.aggregateName},
          ${JSON.stringify(event.aggregateState)}, ${event.eventName}, ${JSON.stringify(event.eventPayload)},
          ${event.occurredAt}
        where exists (select 1 from ${relaysTable} where ${awaiting})
      `),
      db.update(relaysTable).set({
        status: event.aggregateState.status,
        acceptedAt: new Date(event.aggregateState.acceptedAt),
      }).where(awaiting),
    ]);
    return RA.ok(undefined);
  },
});
