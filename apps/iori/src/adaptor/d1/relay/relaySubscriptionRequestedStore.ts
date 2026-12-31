import { RA } from '@iwasa-kosui/result';
import { eq } from 'drizzle-orm';

import { RelayChangedError, type RelaySubscriptionRequestedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { insertD1RelayEventWhen, toD1RelayRow, updateD1Relay } from './relayTransition.ts';

export const createD1RelaySubscriptionRequestedStore = (
  db: IoriD1Db,
): RelaySubscriptionRequestedStore => ({
  store: async (event, from) => {
    if (from !== undefined) return updateD1Relay(db, event, from);
    const relay = event.aggregateState;
    const [inserted] = await db.batch([
      db.insert(relaysTable).values(toD1RelayRow(relay)).onConflictDoNothing(),
      insertD1RelayEventWhen(db, event, eq(relaysTable.relayId, relay.relayId)),
    ]);
    return inserted.meta.changes > 0 ? RA.ok(undefined) : RA.err(RelayChangedError.create(relay));
  },
});
