import type { RequestContext } from '@fedify/fedify';
import { RA } from '@iwasa-kosui/result';

import { createRelayFollow, newRelayFollowUri } from '../adaptor/fedify/relayFollow.ts';
import { INSTANCE_ACTOR_IDENTIFIER } from '../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  RelayActorLookupError,
  type RelayResolverByActorUri,
  type RelaySubscriptionRequestedStore,
} from '../domain/relay/relay.ts';
import { RelayId } from '../domain/relay/relayId.ts';
import { RelayActorUri, RelayInboxUrl } from '../domain/relay/relayUri.ts';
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
  relaySubscriptionRequestedStore: RelaySubscriptionRequestedStore;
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

const lookupRelayActor = (
  ctx: RequestContext<unknown>,
  relayActorUri: string,
) =>
  RA.tryFn(async () => {
    const documentLoader = await ctx.getDocumentLoader({ identifier: INSTANCE_ACTOR_IDENTIFIER });
    const response = await documentLoader(relayActorUri);
    const json = await response.document;
    if (!json || typeof json !== 'object') {
      throw new Error('Invalid response');
    }
    const actorData = json as { inbox?: string; id?: string };
    if (!actorData.inbox || !actorData.id) {
      throw new Error('Missing inbox or id');
    }
    return {
      inboxUrl: RelayInboxUrl.parseOrThrow(actorData.inbox),
      actorUri: RelayActorUri.parseOrThrow(actorData.id),
    };
  }, () => RelayActorLookupError.create({ actorUri: relayActorUri }))();

const create = ({
  relayResolverByActorUri,
  relaySubscriptionRequestedStore,
}: Deps): SubscribeRelayUseCase => {
  const findSubscribed = async (actorUri: string) => {
    const parsed = RelayActorUri.parse(actorUri);
    if (!parsed.ok) return undefined;
    const relay = (await relayResolverByActorUri.resolve({ actorUri: parsed.val })).val;
    return relay !== undefined && Relay.isSubscribed(relay) ? relay : undefined;
  };

  const request = async (
    ctx: RequestContext<unknown>,
    actor: Readonly<{ inboxUrl: RelayInboxUrl; actorUri: RelayActorUri }>,
  ): Promise<Relay> => {
    const existing = (await relayResolverByActorUri.resolve({ actorUri: actor.actorUri })).val;
    if (existing !== undefined && Relay.isSubscribed(existing)) return existing;
    const now = Instant.now();
    const followUri = newRelayFollowUri(ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER).origin);
    const event = existing === undefined
      ? Relay.requestSubscription(
        { relayId: RelayId.generate(), ...actor, createdAt: now, followUri },
        now,
      )
      : Relay.resubscribe(existing, { inboxUrl: actor.inboxUrl, followUri }, now);
    await relaySubscriptionRequestedStore.store(event);
    return event.aggregateState;
  };

  const run = async (input: Input) =>
    RA.flow(
      RA.ok(input),
      RA.andBind('existingRelay', async ({ relayActorUri }) => RA.ok(await findSubscribed(relayActorUri))),
      RA.andThen(({ existingRelay, relayActorUri, ctx }) =>
        existingRelay
          ? RA.ok(existingRelay)
          : RA.flow(
            lookupRelayActor(ctx, relayActorUri),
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
