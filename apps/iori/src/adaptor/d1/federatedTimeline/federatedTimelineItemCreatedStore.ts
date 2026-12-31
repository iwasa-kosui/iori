import { RA } from '@iwasa-kosui/result';
import { and, eq, sql } from 'drizzle-orm';

import type {
  FederatedTimelineItemCreated,
  FederatedTimelineItemCreatedStore,
} from '../../../domain/federatedTimeline/federatedTimelineItem.ts';
import { Relay } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { domainEventsTable, federatedTimelineItemsTable, relaysTable } from '../schema.ts';

export const createD1FederatedTimelineItemCreatedStore = (db: IoriD1Db): FederatedTimelineItemCreatedStore => {
  // 受信の処理中にリレーが解除されても、そのリレーの投稿は追加しない
  const notUnsubscribed = ({ aggregateState }: FederatedTimelineItemCreated) =>
    sql`not exists (select 1 from ${relaysTable} where ${
      and(eq(relaysTable.relayId, aggregateState.relayId), eq(relaysTable.status, Relay.Status.Unsubscribed))
    })`;

  const insertItem = (event: FederatedTimelineItemCreated) => {
    const { federatedTimelineItemId, postId, relayId, receivedAt } = event.aggregateState;
    return db.insert(federatedTimelineItemsTable).select(sql`
      select ${federatedTimelineItemId}, ${postId}, ${relayId}, ${receivedAt}
      where ${notUnsubscribed(event)}
    `);
  };

  const insertEvent = (event: FederatedTimelineItemCreated) =>
    db.insert(domainEventsTable).select(sql`
      select ${event.eventId}, ${JSON.stringify(event.aggregateId)}, ${event.aggregateName},
        ${JSON.stringify(event.aggregateState)}, ${event.eventName}, ${JSON.stringify(event.eventPayload)},
        ${event.occurredAt}
      where ${notUnsubscribed(event)}
    `);

  return {
    store: async (...events) => {
      if (events.length === 0) return RA.ok(undefined);
      const [first, ...rest] = events;
      await db.batch([
        insertItem(first),
        ...rest.map(insertItem),
        ...events.map(insertEvent),
      ]);
      return RA.ok(undefined);
    },
  };
};
