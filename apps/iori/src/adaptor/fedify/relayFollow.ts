import { Follow } from '@fedify/vocab';

import { RelayFollowUri } from '../../domain/relay/relayUri.ts';

export const RELAY_FOLLOW_ID_HASH_PREFIX = '#RelayFollow/';

const PUBLIC_COLLECTION = new URL('https://www.w3.org/ns/activitystreams#Public');

export const newRelayFollowUri = (origin: string): RelayFollowUri =>
  RelayFollowUri.orThrow(new URL(`/${RELAY_FOLLOW_ID_HASH_PREFIX}${crypto.randomUUID()}`, origin).href);

export const createRelayFollow = (actorUri: URL, followUri: RelayFollowUri): Follow =>
  new Follow({
    id: new URL(followUri),
    actor: actorUri,
    object: PUBLIC_COLLECTION,
    to: PUBLIC_COLLECTION,
  });
