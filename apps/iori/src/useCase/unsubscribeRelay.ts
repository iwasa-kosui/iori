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
  type RelayUndoFollowFailedStore,
  type RelayUndoFollowSentStore,
  type RelayUnsubscribedStore,
  type RelayUnsubscriptionOutcome,
  type SubscribedRelay,
  type UndoFollowUnsentRelay,
  type UnsubscribedRelay,
} from '../domain/relay/relay.ts';
import type { RelayId } from '../domain/relay/relayId.ts';
import { lookupRelayActor } from './helper/lookupRelayActor.ts';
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
  relayUndoFollowSentStore: RelayUndoFollowSentStore;
  relayUndoFollowFailedStore: RelayUndoFollowFailedStore;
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

const lookupKeyUri = async (ctx: RequestContext<unknown>, relay: SubscribedRelay) => {
  if (relay.keyUri !== null) return relay.keyUri;
  try {
    return (await lookupRelayActor(ctx, relay.actorUri)).keyUri;
  } catch (error) {
    getLogger().warn(`Failed to look up the key of a relay: ${relay.actorUri} - ${String(error)}`);
    return null;
  }
};

const create = ({
  relayResolver,
  relayUnsubscribedStore,
  relayUndoFollowSentStore,
  relayUndoFollowFailedStore,
}: Deps): UnsubscribeRelayUseCase => {
  // リレーの状態に左右されずに解除するため、送信の失敗は記録して、次の解除で送り直す
  const deliverUndo = async (ctx: RequestContext<unknown>, relay: UnsubscribedRelay): Promise<void> => {
    try {
      await sendUndoFollowActivity(ctx, relay);
    } catch (error) {
      getLogger().warn(`Failed to send Undo Follow to a relay: ${relay.actorUri} - ${String(error)}`);
      await relayUndoFollowFailedStore.store(Relay.failUndoFollow(relay, Instant.now()));
    }
  };

  const unsubscribe = async (
    ctx: RequestContext<unknown>,
    relay: SubscribedRelay,
  ): Promise<RelayUnsubscriptionOutcome> => {
    const event = Relay.unsubscribe(relay, { keyUri: await lookupKeyUri(ctx, relay) }, Instant.now());
    const outcome = (await relayUnsubscribedStore.store(event)).val;
    if (outcome.type === 'unsubscribed') await deliverUndo(ctx, event.aggregateState);
    return outcome;
  };

  const resendUndo = async (
    ctx: RequestContext<unknown>,
    relay: UndoFollowUnsentRelay,
  ): Promise<RelayUnsubscriptionOutcome> => {
    const event = Relay.sendUndoFollow(relay, Instant.now());
    const claim = (await relayUndoFollowSentStore.store(event)).val;
    if (claim.type === 'claimed') await deliverUndo(ctx, event.aggregateState);
    return { type: 'alreadyUnsubscribed' };
  };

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
      RA.andThen(async ({ relay, ctx }) => {
        if (Relay.isSubscribed(relay)) return RA.ok(await unsubscribe(ctx, relay));
        if (Relay.isUndoFollowUnsent(relay)) return RA.ok(await resendUndo(ctx, relay));
        return RA.ok<RelayUnsubscriptionOutcome>({ type: 'alreadyUnsubscribed' });
      }),
    );

  return { run };
};

export const UnsubscribeRelayUseCase = {
  create,
} as const;
