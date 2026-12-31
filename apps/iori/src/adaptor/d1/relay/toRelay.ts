import { getLogger } from '@logtape/logtape';

import { Relay } from '../../../domain/relay/relay.ts';
import { relaysTable } from '../schema.ts';

export const reconstructD1Relay = (row: typeof relaysTable.$inferSelect): Relay | undefined => {
  const relay = Relay.parse({
    ...row,
    createdAt: row.createdAt.getTime(),
    acceptedAt: row.acceptedAt?.getTime() ?? null,
  });
  if (relay.ok) return relay.val;
  getLogger().warn(`Ignoring an invalid relay: ${row.relayId} - ${relay.err.message}`);
  return undefined;
};
