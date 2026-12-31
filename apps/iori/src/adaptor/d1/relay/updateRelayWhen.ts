import { type SQL, sql } from 'drizzle-orm';

import type { IoriD1Db } from '../client.ts';
import { toD1DomainEventRow } from '../eventRow.ts';
import { domainEventsTable, relaysTable } from '../schema.ts';

// 読み込んだ後に状態が変わった行は、更新せず、イベントも残さない
export const updateRelayWhen = async (
  db: IoriD1Db,
  event: Parameters<typeof toD1DomainEventRow>[0],
  condition: SQL | undefined,
  values: Partial<typeof relaysTable.$inferInsert>,
) => {
  const row = toD1DomainEventRow(event);
  const [, updated] = await db.batch([
    db.insert(domainEventsTable).select(sql`
      select ${row.eventId}, ${row.aggregateId}, ${row.aggregateName}, ${row.aggregateState},
        ${row.eventName}, ${row.eventPayload}, ${event.occurredAt}
      where exists (select 1 from ${relaysTable} where ${condition})
    `),
    db.update(relaysTable).set(values).where(condition),
  ]);
  return updated.meta.changes > 0;
};
