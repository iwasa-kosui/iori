import { RA } from '@iwasa-kosui/result';
import { and, eq, ne, sql } from 'drizzle-orm';

import { Relay, type RelayUnsubscribedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { domainEventsTable, relaysTable } from '../schema.ts';

export const createD1RelayUnsubscribedStore = (db: IoriD1Db): RelayUnsubscribedStore => ({
  store: async (event) => {
    const subscribed = and(
      eq(relaysTable.relayId, event.aggregateState.relayId),
      ne(relaysTable.status, Relay.Status.Unsubscribed),
    );
    // 受信済みの投稿が relayId を参照するので、行は残す
    const [, updated] = await db.batch([
      db.insert(domainEventsTable).select(sql`
        select ${event.eventId}, ${JSON.stringify(event.aggregateId)}, ${event.aggregateName},
          ${JSON.stringify(event.aggregateState)}, ${event.eventName}, ${JSON.stringify(event.eventPayload)},
          ${event.occurredAt}
        where exists (select 1 from ${relaysTable} where ${subscribed})
      `),
      db.update(relaysTable).set({
        status: event.aggregateState.status,
        lastUnsubscribedAt: new Date(event.aggregateState.lastUnsubscribedAt),
      }).where(subscribed),
    ]);
    return RA.ok({ type: updated.meta.changes > 0 ? 'unsubscribed' as const : 'alreadyUnsubscribed' as const });
  },
});
