import type { RelaySubscriptionAcceptedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { updateD1Relay } from './relayTransition.ts';

export const createD1RelaySubscriptionAcceptedStore = (db: IoriD1Db): RelaySubscriptionAcceptedStore => ({
  store: (event, from) => updateD1Relay(db, event, from),
});
