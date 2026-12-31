import { RA } from '@iwasa-kosui/result';
import { eq } from 'drizzle-orm';

import type { AcceptedRelaysResolver } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { reconstructD1Relay } from './toRelay.ts';

export const createD1AcceptedRelaysResolver = (db: IoriD1Db): AcceptedRelaysResolver => ({
  resolve: async () => {
    const rows = await db.select()
      .from(relaysTable)
      .where(eq(relaysTable.status, 'accepted'));
    return RA.ok(rows.map(reconstructD1Relay).filter((relay) => relay !== undefined));
  },
});
