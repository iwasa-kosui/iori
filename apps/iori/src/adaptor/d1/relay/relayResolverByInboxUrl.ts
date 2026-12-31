import { RA } from '@iwasa-kosui/result';
import { eq } from 'drizzle-orm';

import type { RelayResolverByInboxUrl } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { reconstructD1Relay } from './toRelay.ts';

export const createD1RelayResolverByInboxUrl = (db: IoriD1Db): RelayResolverByInboxUrl => ({
  resolve: async ({ inboxUrl }) => {
    const [row] = await db.select().from(relaysTable).where(eq(relaysTable.inboxUrl, inboxUrl)).limit(1);
    return RA.ok(row === undefined ? undefined : reconstructD1Relay(row));
  },
});
