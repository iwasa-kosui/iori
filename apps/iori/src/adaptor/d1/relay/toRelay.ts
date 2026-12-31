import { Relay } from '../../../domain/relay/relay.ts';
import { relaysTable } from '../schema.ts';

export const reconstructD1Relay = (row: typeof relaysTable.$inferSelect): Relay =>
  Relay.parseOrThrow({
    ...row,
    createdAt: row.createdAt.getTime(),
    acceptedAt: row.acceptedAt?.getTime() ?? null,
  });
