import { RA } from '@iwasa-kosui/result';
import { and, eq, exists } from 'drizzle-orm';

import { RelayChangedError, type RelayDeletedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { federatedTimelineItemsTable, relaysTable } from '../schema.ts';
import { insertD1RelayEventWhen, isUnchangedD1Relay } from './relayTransition.ts';

export const createD1RelayDeletedStore = (db: IoriD1Db): RelayDeletedStore => ({
  store: async (event, from) => {
    const condition = isUnchangedD1Relay(from);
    const [, , deleted] = await db.batch([
      insertD1RelayEventWhen(db, event, condition),
      // relayId の外部キーがあるので、先に消す
      db.delete(federatedTimelineItemsTable).where(and(
        eq(federatedTimelineItemsTable.relayId, from.relayId),
        exists(db.select({ relayId: relaysTable.relayId }).from(relaysTable).where(condition)),
      )),
      db.delete(relaysTable).where(condition),
    ]);
    return deleted.meta.changes > 0 ? RA.ok(undefined) : RA.err(RelayChangedError.create(from));
  },
});
