import type { RequestContext } from '@fedify/fedify';
import { RA, Result } from '@iwasa-kosui/result';
import { getLogger } from '@logtape/logtape';

import { createRelayFollow, newRelayFollowUri } from '../adaptor/fedify/relayFollow.ts';
import { INSTANCE_ACTOR_IDENTIFIER } from '../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  RelayActorLookupError,
  RelayAlreadyExistsError,
  type RelayChangedError,
  type RelayResolverByActorUri,
  type RelayResolverByInboxUrl,
  type RelaySubscriptionRequestedStore,
  type RequestedRelay,
} from '../domain/relay/relay.ts';
import { RelayId } from '../domain/relay/relayId.ts';
import { RelayActorUri, RelayInboxUrl } from '../domain/relay/relayUri.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayActorUri: string;
  ctx: RequestContext<unknown>;
}>;

type Ok = Readonly<{
  relay: Relay;
  follow: 'queued' | 'failed' | 'skipped';
}>;

type Err = RelayActorLookupError | RelayAlreadyExistsError | RelayChangedError;

export type SubscribeRelayUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolverByActorUri: RelayResolverByActorUri;
  relayResolverByInboxUrl: RelayResolverByInboxUrl;
  relaySubscriptionRequestedStore: RelaySubscriptionRequestedStore;
}>;

const sendFollowActivity = async (
  ctx: RequestContext<unknown>,
  relay: RequestedRelay,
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
    createRelayFollow(actorUri, relay.followUri),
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
    // 別のサーバーの文書で、既存のリレーの宛先を書き換えさせない
    if (new URL(actorData.id).origin !== new URL(relayActorUri).origin) {
      throw new Error('The actor id is on another origin');
    }
    return {
      inboxUrl: RelayInboxUrl.orThrow(actorData.inbox),
      actorUri: RelayActorUri.orThrow(actorData.id),
    };
  }, () => RelayActorLookupError.create({ actorUri: relayActorUri }))();

const create = ({
  relayResolverByActorUri,
  relayResolverByInboxUrl,
  relaySubscriptionRequestedStore,
}: Deps): SubscribeRelayUseCase => {
  const now = Instant.now();

  const run = async ({ relayActorUri, ctx }: Input): Promise<Result<Ok, Err>> => {
    const looked = await lookupRelayActor(ctx, relayActorUri);
    if (!looked.ok) return looked;
    const actor = looked.val;
    const sameInbox = (await relayResolverByInboxUrl.resolve({ inboxUrl: actor.inboxUrl })).val;
    const from = (await relayResolverByActorUri.resolve({ actorUri: actor.actorUri })).val
      ?? (await relayResolverByActorUri.resolve({ actorUri: relayActorUri })).val
      ?? (sameInbox !== undefined && !Relay.isSubscribed(sameInbox) ? sameInbox : undefined);
    if (sameInbox !== undefined && sameInbox.relayId !== from?.relayId) {
      return Result.err(RelayAlreadyExistsError.create({ actorUri: sameInbox.actorUri }));
    }

    const requested = { ...actor, followUri: newRelayFollowUri(ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER).origin) };
    const event = from === undefined
      ? Relay.requestSubscription({ relayId: RelayId.generate(), ...requested, createdAt: now }, now)
      : Relay.resubscribe(from, requested, now);
    const relay = event.aggregateState;
    const stored = await relaySubscriptionRequestedStore.store(event, from);
    if (!stored.ok) {
      const current = (await relayResolverByActorUri.resolve({ actorUri: from?.actorUri ?? actor.actorUri })).val;
      return current === undefined ? stored : Result.ok({ relay: current, follow: 'skipped' });
    }

    try {
      await sendFollowActivity(ctx, relay);
      return Result.ok({ relay, follow: 'queued' });
    } catch (error) {
      getLogger().warn(`Failed to send Follow to a relay: ${relay.actorUri} - ${String(error)}`);
      return Result.ok({ relay, follow: 'failed' });
    }
  };

  return { run };
};

export const SubscribeRelayUseCase = {
  create,
} as const;
