import { RA } from '@iwasa-kosui/result';
import { desc, ne } from 'drizzle-orm';

import { type AllRelaysResolver, Relay } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { reconstructD1Relay } from './toRelay.ts';

export const createD1AllRelaysResolver = (db: IoriD1Db): AllRelaysResolver => ({
  resolve: async () => {
    const rows = await db.select()
      .from(relaysTable)
      .where(ne(relaysTable.status, Relay.Status.Unsubscribed))
      .orderBy(desc(relaysTable.createdAt));
    return RA.ok(rows.map(reconstructD1Relay).filter(Relay.isSubscribed));
  },
});
