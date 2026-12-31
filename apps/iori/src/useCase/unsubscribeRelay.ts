import type { RequestContext } from '@fedify/fedify';
import { Undo } from '@fedify/vocab';
import { RA } from '@iwasa-kosui/result';
import { getLogger } from '@logtape/logtape';

import {
  createRelayFollow,
  newRelayFollowUri,
  RELAY_UNDO_FOLLOW_ID_HASH_PREFIX,
} from '../adaptor/fedify/relayFollow.ts';
import { INSTANCE_ACTOR_IDENTIFIER } from '../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  RelayNotFoundError,
  type RelayResolver,
  type RelayUnsubscribedStore,
  type RelayUnsubscriptionOutcome,
} from '../domain/relay/relay.ts';
import type { RelayId } from '../domain/relay/relayId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayId: RelayId;
  ctx: RequestContext<unknown>;
}>;

type Ok = RelayUnsubscriptionOutcome;

type Err = RelayNotFoundError;

export type UnsubscribeRelayUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolver: RelayResolver;
  relayUnsubscribedStore: RelayUnsubscribedStore;
}>;

const sendUndoFollowActivity = async (ctx: RequestContext<unknown>, relay: Relay): Promise<void> => {
  const keys = await ctx.getActorKeyPairs(INSTANCE_ACTOR_IDENTIFIER);
  const actorUri = ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER);
  await ctx.sendActivity(
    keys,
    {
      id: new URL(relay.actorUri),
      inboxId: new URL(relay.inboxUrl),
    },
    new Undo({
      id: new URL(`/${RELAY_UNDO_FOLLOW_ID_HASH_PREFIX}${crypto.randomUUID()}`, actorUri.origin),
      actor: actorUri,
      object: createRelayFollow(actorUri, relay.followUri ?? newRelayFollowUri(actorUri.origin)),
    }),
  );
};

const create = ({
  relayResolver,
  relayUnsubscribedStore,
}: Deps): UnsubscribeRelayUseCase => {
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
      RA.andBind('outcome', ({ relay }) =>
        Relay.isSubscribed(relay)
          ? relayUnsubscribedStore.store(Relay.unsubscribe(relay, Instant.now()))
          : RA.ok<RelayUnsubscriptionOutcome>({ type: 'alreadyUnsubscribed' })),
      RA.andThrough(async ({ relay, ctx, outcome }) => {
        if (outcome.type === 'alreadyUnsubscribed') return RA.ok(undefined);
        // リレーの状態に左右されずに解除するため、送信の失敗は記録だけする
        try {
          await sendUndoFollowActivity(ctx, relay);
        } catch (error) {
          getLogger().warn(`Failed to send Undo Follow to a relay: ${relay.actorUri} - ${String(error)}`);
        }
        return RA.ok(undefined);
      }),
      RA.map(({ outcome }) => outcome),
    );

  return { run };
};

export const UnsubscribeRelayUseCase = {
  create,
} as const;
