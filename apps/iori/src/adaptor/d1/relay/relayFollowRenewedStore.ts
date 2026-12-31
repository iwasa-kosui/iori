import { RA } from '@iwasa-kosui/result';
import { and, eq, inArray } from 'drizzle-orm';

import { Relay, type RelayFollowRenewedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { updateRelayWhen } from './updateRelayWhen.ts';

export const createD1RelayFollowRenewedStore = (db: IoriD1Db): RelayFollowRenewedStore => ({
  store: async (event) => {
    await updateRelayWhen(
      db,
      event,
      and(
        eq(relaysTable.relayId, event.aggregateState.relayId),
        inArray(relaysTable.status, [Relay.Status.Pending, Relay.Status.Rejected]),
      ),
      { status: event.aggregateState.status, followUri: event.aggregateState.followUri },
    );
    return RA.ok(undefined);
  },
});
