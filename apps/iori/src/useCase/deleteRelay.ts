import { RA } from '@iwasa-kosui/result';

import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  type RelayChangedError,
  type RelayDeletedStore,
  RelayNotFoundError,
  type RelayResolver,
  type RelayStillSubscribedError,
} from '../domain/relay/relay.ts';
import type { RelayId } from '../domain/relay/relayId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayId: RelayId;
}>;

type Ok = void;

type Err = RelayNotFoundError | RelayStillSubscribedError | RelayChangedError;

export type DeleteRelayUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolver: RelayResolver;
  relayDeletedStore: RelayDeletedStore;
}>;

const create = ({
  relayResolver,
  relayDeletedStore,
}: Deps): DeleteRelayUseCase => {
  const now = Instant.now();

  const run = async ({ relayId }: Input) =>
    RA.flow(
      relayResolver.resolve({ relayId }),
      RA.andThen((relay) => relay ? RA.ok({ relay }) : RA.err(RelayNotFoundError.create({ relayId }))),
      RA.andBind('event', async ({ relay }) => Relay.deleteRelay(relay, now)),
      RA.andThen(({ relay, event }) => relayDeletedStore.store(event, relay)),
    );

  return { run };
};

export const DeleteRelayUseCase = {
  create,
} as const;
