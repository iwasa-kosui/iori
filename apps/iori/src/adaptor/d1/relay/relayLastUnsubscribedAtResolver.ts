import { RA } from '@iwasa-kosui/result';
import { max } from 'drizzle-orm';

import { Instant } from '../../../domain/instant/instant.ts';
import type { RelayLastUnsubscribedAtResolver } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';

export const createD1RelayLastUnsubscribedAtResolver = (db: IoriD1Db): RelayLastUnsubscribedAtResolver => ({
  resolve: async () => {
    const [row] = await db.select({ lastUnsubscribedAt: max(relaysTable.lastUnsubscribedAt) }).from(relaysTable);
    const latest = row?.lastUnsubscribedAt ?? null;
    return RA.ok(latest === null ? undefined : Instant.orThrow(latest.getTime()));
  },
});
