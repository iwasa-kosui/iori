import { RA } from '@iwasa-kosui/result';
import { and, eq, ne } from 'drizzle-orm';

import { Relay, type RelayUnsubscribedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { relaysTable } from '../schema.ts';
import { updateRelayWhen } from './updateRelayWhen.ts';

export const createD1RelayUnsubscribedStore = (db: IoriD1Db): RelayUnsubscribedStore => ({
  store: async (event) => {
    const { relayId, status, keyUri, lastUnsubscribedAt, undoSentAt } = event.aggregateState;
    // 受信済みの投稿が relayId を参照するので、行は残す
    const written = await updateRelayWhen(
      db,
      event,
      and(eq(relaysTable.relayId, relayId), ne(relaysTable.status, Relay.Status.Unsubscribed)),
      {
        status,
        keyUri,
        lastUnsubscribedAt: new Date(lastUnsubscribedAt),
        undoSentAt: undoSentAt === null ? null : new Date(undoSentAt),
      },
    );
    return RA.ok({ type: written ? 'unsubscribed' as const : 'alreadyUnsubscribed' as const });
  },
});
