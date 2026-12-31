import { RA } from '@iwasa-kosui/result';
import { and, eq, isNull, ne, notExists, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';

import {
  type Relay,
  RelayChangedError,
  type RelaySubscriptionAccepted,
  type RelaySubscriptionRequested,
  type RelayUnsubscribed,
} from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { domainEventsTable, relaysTable } from '../schema.ts';

const otherRelay = alias(relaysTable, 'other_relay');

export const toD1RelayRow = (relay: Relay) => ({
  ...relay,
  createdAt: new Date(relay.createdAt),
  acceptedAt: relay.acceptedAt === null ? null : new Date(relay.acceptedAt),
});

const isUnchanged = ({ relayId, inboxUrl, actorUri, status, followUri }: Relay) =>
  and(
    eq(relaysTable.relayId, relayId),
    eq(relaysTable.inboxUrl, inboxUrl),
    eq(relaysTable.actorUri, actorUri),
    eq(relaysTable.status, status),
    followUri === null ? isNull(relaysTable.followUri) : eq(relaysTable.followUri, followUri),
  );

const hasFreeUrls = (db: IoriD1Db, { relayId, inboxUrl, actorUri }: Relay) =>
  notExists(
    db.select({ relayId: otherRelay.relayId }).from(otherRelay).where(and(
      ne(otherRelay.relayId, relayId),
      or(eq(otherRelay.inboxUrl, inboxUrl), eq(otherRelay.actorUri, actorUri)),
    )),
  );

export const insertD1RelayEventWhen = (
  db: IoriD1Db,
  event: Parameters<typeof toD1DomainEventRow>[0],
  condition: SQL | undefined,
) => {
  const row = toD1DomainEventRow(event);
  return db.insert(domainEventsTable).select(sql`
    select ${row.eventId}, ${row.aggregateId}, ${row.aggregateName}, ${row.aggregateState},
      ${row.eventName}, ${row.eventPayload}, ${event.occurredAt}
    where exists (select 1 from ${relaysTable} where ${condition})
  `);
};

export const updateD1Relay = async (
  db: IoriD1Db,
  event: RelaySubscriptionRequested | RelaySubscriptionAccepted | RelayUnsubscribed,
  from: Relay,
) => {
  const condition = and(isUnchanged(from), hasFreeUrls(db, event.aggregateState));
  const [, updated] = await db.batch([
    insertD1RelayEventWhen(db, event, condition),
    db.update(relaysTable).set(toD1RelayRow(event.aggregateState)).where(condition),
  ]);
  return updated.meta.changes > 0 ? RA.ok(undefined) : RA.err(RelayChangedError.create(from));
};
