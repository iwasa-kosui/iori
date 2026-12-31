import { RA } from '@iwasa-kosui/result';
import { and, eq } from 'drizzle-orm';

import { Relay, type RelayUndoFollowFailedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { updateRelayWhen } from './updateRelayWhen.ts';

export const createD1RelayUndoFollowFailedStore = (db: IoriD1Db): RelayUndoFollowFailedStore => ({
  store: async (event) => {
    await updateRelayWhen(
      db,
      event,
      and(eq(relaysTable.relayId, event.aggregateState.relayId), eq(relaysTable.status, Relay.Status.Unsubscribed)),
      { undoSentAt: null },
    );
    return RA.ok(undefined);
  },
});
