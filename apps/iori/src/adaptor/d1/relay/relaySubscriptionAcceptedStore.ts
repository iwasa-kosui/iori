import { RA } from '@iwasa-kosui/result';
import { and, eq, inArray } from 'drizzle-orm';

import { Relay, type RelaySubscriptionAcceptedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { updateRelayWhen } from './updateRelayWhen.ts';

export const createD1RelaySubscriptionAcceptedStore = (db: IoriD1Db): RelaySubscriptionAcceptedStore => ({
  store: async (event) => {
    await updateRelayWhen(
      db,
      event,
      and(
        eq(relaysTable.relayId, event.aggregateState.relayId),
        inArray(relaysTable.status, [Relay.Status.Pending, Relay.Status.Rejected]),
      ),
      { status: event.aggregateState.status, acceptedAt: new Date(event.aggregateState.acceptedAt) },
    );
    return RA.ok(undefined);
  },
});
