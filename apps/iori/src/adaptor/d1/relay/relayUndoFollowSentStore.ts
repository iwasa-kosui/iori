import { RA } from '@iwasa-kosui/result';
import { and, eq, isNull } from 'drizzle-orm';

import { Relay, type RelayUndoFollowSentStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { updateRelayWhen } from './updateRelayWhen.ts';

export const createD1RelayUndoFollowSentStore = (db: IoriD1Db): RelayUndoFollowSentStore => ({
  store: async (event) => {
    const written = await updateRelayWhen(
      db,
      event,
      and(
        eq(relaysTable.relayId, event.aggregateState.relayId),
        eq(relaysTable.status, Relay.Status.Unsubscribed),
        isNull(relaysTable.undoSentAt),
      ),
      { undoSentAt: new Date(event.eventPayload.sentAt) },
    );
    return RA.ok({ type: written ? 'claimed' as const : 'alreadyClaimed' as const });
  },
});
