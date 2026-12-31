import type { RelayUnsubscribedStore } from '../../../domain/relay/relay.ts';
import type { IoriD1Db } from '../client.ts';
import { updateD1Relay } from './relayTransition.ts';

export const createD1RelayUnsubscribedStore = (db: IoriD1Db): RelayUnsubscribedStore => ({
  store: (event, from) => updateD1Relay(db, event, from),
});
