import { RA } from '@iwasa-kosui/result';

import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  type RelayChangedError,
  type RelayNotAwaitingAcceptanceError,
  RelayNotFoundError,
  type RelayResolverByActorUri,
  type RelaySubscriptionAcceptedStore,
} from '../domain/relay/relay.ts';
import type { RelayFollowUri } from '../domain/relay/relayUri.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayActorUri: string;
  followUri?: RelayFollowUri;
}>;

type Ok = Relay;

type Err = RelayNotFoundError | RelayNotAwaitingAcceptanceError | RelayChangedError;

export type AcceptRelaySubscriptionUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolverByActorUri: RelayResolverByActorUri;
  relaySubscriptionAcceptedStore: RelaySubscriptionAcceptedStore;
}>;

const create = ({
  relayResolverByActorUri,
  relaySubscriptionAcceptedStore,
}: Deps): AcceptRelaySubscriptionUseCase => {
  const now = Instant.now();

  const run = async (input: Input) =>
    RA.flow(
      RA.ok(input),
      RA.andBind('existingRelay', ({ relayActorUri }) => relayResolverByActorUri.resolve({ actorUri: relayActorUri })),
      RA.andBind('relay', ({ existingRelay, relayActorUri }) =>
        existingRelay
          ? RA.ok(existingRelay)
          : RA.err(RelayNotFoundError.create({ actorUri: relayActorUri }))),
      RA.andBind('event', async ({ relay, followUri }) => Relay.acceptSubscription(relay, followUri, now)),
      RA.andThrough(({ relay, event }) => relaySubscriptionAcceptedStore.store(event, relay)),
      RA.map(({ event }) => event.aggregateState),
    );

  return { run };
};

export const AcceptRelaySubscriptionUseCase = {
  create,
} as const;
