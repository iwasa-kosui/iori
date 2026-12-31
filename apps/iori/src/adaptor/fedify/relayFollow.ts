import { Follow } from '@fedify/vocab';

import { RelayFollowUri } from '../../domain/relay/relayUri.ts';

export const RELAY_FOLLOW_ID_HASH_PREFIX = '#RelayFollow/';
export const RELAY_UNDO_FOLLOW_ID_HASH_PREFIX = '#RelayUndoFollow/';

const PUBLIC_COLLECTION = new URL('https://www.w3.org/ns/activitystreams#Public');

export const newRelayFollowUri = (origin: string): RelayFollowUri =>
  RelayFollowUri.orThrow(new URL(`/${RELAY_FOLLOW_ID_HASH_PREFIX}${crypto.randomUUID()}`, origin).href);

// 購読と解除で同じ Follow を送るため、組み立てはここに置く
export const createRelayFollow = (actorUri: URL, followUri: RelayFollowUri): Follow =>
  new Follow({
    id: new URL(followUri),
    actor: actorUri,
    object: PUBLIC_COLLECTION,
    to: PUBLIC_COLLECTION,
  });
