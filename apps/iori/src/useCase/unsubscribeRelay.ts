import { type RequestContext } from '@fedify/fedify';
import { Undo } from '@fedify/vocab';
import { RA } from '@iwasa-kosui/result';
import { getLogger } from '@logtape/logtape';

import { createRelayFollow, newRelayFollowUri } from '../adaptor/fedify/relayFollow.ts';
import { INSTANCE_ACTOR_IDENTIFIER } from '../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  type RelayChangedError,
  RelayNotFoundError,
  type RelayResolver,
  type RelayUnsubscribedStore,
  type UnsubscribedRelay,
} from '../domain/relay/relay.ts';
import type { RelayId } from '../domain/relay/relayId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayId: RelayId;
  ctx: RequestContext<unknown>;
}>;

type Ok = Readonly<{ undoFollow: 'queued' | 'failed' }>;

type Err = RelayNotFoundError | RelayChangedError;

export type UnsubscribeRelayUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolver: RelayResolver;
  relayUnsubscribedStore: RelayUnsubscribedStore;
}>;

const sendUndoFollowActivity = async (ctx: RequestContext<unknown>, relay: UnsubscribedRelay): Promise<void> => {
  // Get key pairs directly to ensure proper signing
  const keys = await ctx.getActorKeyPairs(INSTANCE_ACTOR_IDENTIFIER);
  const actorUri = ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER);
  await ctx.sendActivity(
    keys,
    {
      id: new URL(relay.actorUri),
      inboxId: new URL(relay.inboxUrl),
    },
    new Undo({
      actor: actorUri,
      // 送った Follow の id が残っていないリレーは、actor と object で照合される
      object: createRelayFollow(actorUri, relay.followUri ?? newRelayFollowUri(actorUri.origin)),
      to: new URL(relay.actorUri),
    }),
  );
};

const create = ({
  relayResolver,
  relayUnsubscribedStore,
}: Deps): UnsubscribeRelayUseCase => {
  const now = Instant.now();

  const run = async (input: Input) =>
    RA.flow(
      RA.ok(input),
      RA.andBind('relay', ({ relayId }) =>
        RA.flow(
          relayResolver.resolve({ relayId }),
          RA.andThen((relay) =>
            relay
              ? RA.ok(relay)
              : RA.err(RelayNotFoundError.create({ relayId }))
          ),
        )),
      RA.andBind('unsubscribed', ({ relay }) => {
        if (!Relay.isSubscribed(relay)) return RA.ok(relay);
        const event = Relay.unsubscribe(relay, now);
        return RA.flow(
          relayUnsubscribedStore.store(event, relay),
          RA.map(() => event.aggregateState),
        );
      }),
      RA.andThen(async ({ unsubscribed, ctx }) => {
        try {
          await sendUndoFollowActivity(ctx, unsubscribed);
          return RA.ok<Ok>({ undoFollow: 'queued' });
        } catch (error) {
          getLogger().warn(`Failed to send Undo Follow to a relay: ${unsubscribed.actorUri} - ${String(error)}`);
          return RA.ok<Ok>({ undoFollow: 'failed' });
        }
      }),
    );

  return { run };
};

export const UnsubscribeRelayUseCase = {
  create,
} as const;
