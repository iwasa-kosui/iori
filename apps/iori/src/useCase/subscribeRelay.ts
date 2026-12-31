import type { RequestContext } from '@fedify/fedify';
import { RA } from '@iwasa-kosui/result';

import { createRelayFollow, newRelayFollowUri } from '../adaptor/fedify/relayFollow.ts';
import { INSTANCE_ACTOR_IDENTIFIER } from '../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  RelayActorLookupError,
  type RelayFollowRenewedStore,
  type RelayResolverByActorUri,
  type RelayResolverByInboxUrl,
  type RelaySubscriptionRequestedStore,
  type SubscribedRelay,
} from '../domain/relay/relay.ts';
import { RelayId } from '../domain/relay/relayId.ts';
import { RelayActorUri, type RelayInboxUrl } from '../domain/relay/relayUri.ts';
import { lookupRelayActor } from './helper/lookupRelayActor.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayActorUri: string;
  ctx: RequestContext<unknown>;
}>;

type Ok = Relay;

type Err = RelayActorLookupError;

export type SubscribeRelayUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolverByActorUri: RelayResolverByActorUri;
  relayResolverByInboxUrl: RelayResolverByInboxUrl;
  relaySubscriptionRequestedStore: RelaySubscriptionRequestedStore;
  relayFollowRenewedStore: RelayFollowRenewedStore;
}>;

const sendFollowActivity = async (
  ctx: RequestContext<unknown>,
  relay: Relay,
): Promise<void> => {
  // Get key pairs directly to ensure proper signing
  const keys = await ctx.getActorKeyPairs(INSTANCE_ACTOR_IDENTIFIER);
  const actorUri = ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER);
  await ctx.sendActivity(
    keys,
    {
      id: new URL(relay.actorUri),
      inboxId: new URL(relay.inboxUrl),
    },
    createRelayFollow(actorUri, relay.followUri ?? newRelayFollowUri(actorUri.origin)),
  );
};

const create = ({
  relayResolverByActorUri,
  relayResolverByInboxUrl,
  relaySubscriptionRequestedStore,
  relayFollowRenewedStore,
}: Deps): SubscribeRelayUseCase => {
  const findSubscribed = async (actorUri: string) => {
    const parsed = RelayActorUri.parse(actorUri);
    if (!parsed.ok) return undefined;
    const relay = (await relayResolverByActorUri.resolve({ actorUri: parsed.val })).val;
    return relay !== undefined && Relay.isSubscribed(relay) ? relay : undefined;
  };

  const newFollowUri = (ctx: RequestContext<unknown>) =>
    newRelayFollowUri(ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER).origin);

  const prepareResend = async (ctx: RequestContext<unknown>, relay: SubscribedRelay): Promise<Relay> => {
    if (Relay.isAccepted(relay)) return relay;
    const event = Relay.renewFollow(relay, newFollowUri(ctx), Instant.now());
    await relayFollowRenewedStore.store(event);
    return event.aggregateState;
  };

  // actor の URI が変わっても inbox が同じなら、解除した記録を使い直す
  const findRecord = async ({ actorUri, inboxUrl }: Readonly<{ actorUri: RelayActorUri; inboxUrl: RelayInboxUrl }>) => {
    const byActorUri = (await relayResolverByActorUri.resolve({ actorUri })).val;
    if (byActorUri !== undefined) return byActorUri;
    const byInboxUrl = (await relayResolverByInboxUrl.resolve({ inboxUrl })).val;
    return byInboxUrl === undefined || Relay.isSubscribed(byInboxUrl) ? undefined : byInboxUrl;
  };

  const request = async (
    ctx: RequestContext<unknown>,
    actor: Awaited<ReturnType<typeof lookupRelayActor>>,
  ): Promise<Relay> => {
    const existing = await findRecord(actor);
    if (existing !== undefined && Relay.isSubscribed(existing)) return prepareResend(ctx, existing);
    const now = Instant.now();
    const followUri = newFollowUri(ctx);
    const event = existing === undefined
      ? Relay.requestSubscription(
        { relayId: RelayId.generate(), ...actor, createdAt: now, followUri },
        now,
      )
      : Relay.resubscribe(existing, { ...actor, followUri }, now);
    await relaySubscriptionRequestedStore.store(event);
    return event.aggregateState;
  };

  const run = async (input: Input) =>
    RA.flow(
      RA.ok(input),
      RA.andBind('existingRelay', async ({ relayActorUri }) => RA.ok(await findSubscribed(relayActorUri))),
      RA.andThen(({ existingRelay, relayActorUri, ctx }) =>
        existingRelay
          ? RA.flow(
            RA.ok(existingRelay),
            RA.andThen(async (relay) => RA.ok(await prepareResend(ctx, relay))),
          )
          : RA.flow(
            RA.tryFn(
              () => lookupRelayActor(ctx, relayActorUri),
              () => RelayActorLookupError.create({ actorUri: relayActorUri }),
            )(),
            RA.andThen(async (actor) => RA.ok(await request(ctx, actor))),
          )
      ),
      RA.andThrough((relay) => sendFollowActivity(input.ctx, relay).then(() => RA.ok(undefined))),
    );

  return { run };
};

export const SubscribeRelayUseCase = {
  create,
} as const;
