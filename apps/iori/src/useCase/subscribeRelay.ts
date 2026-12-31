import type { RequestContext } from '@fedify/fedify';
import { RA, Result } from '@iwasa-kosui/result';

import { createRelayFollow, newRelayFollowUri } from '../adaptor/fedify/relayFollow.ts';
import { INSTANCE_ACTOR_IDENTIFIER } from '../adaptor/fedify/sharedKeyDispatcher.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  Relay,
  RelayActorLookupError,
  type RelayChangedError,
  type RelayResolverByActorUri,
  type RelayResolverByInboxUrl,
  type RelaySubscriptionRequested,
  type RelaySubscriptionRequestedStore,
} from '../domain/relay/relay.ts';
import { RelayId } from '../domain/relay/relayId.ts';
import { RelayActorUri, type RelayFollowUri, RelayInboxUrl } from '../domain/relay/relayUri.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  relayActorUri: string;
  ctx: RequestContext<unknown>;
}>;

type Ok = Relay;

type Err = RelayActorLookupError | RelayChangedError;

export type SubscribeRelayUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  relayResolverByActorUri: RelayResolverByActorUri;
  relayResolverByInboxUrl: RelayResolverByInboxUrl;
  relaySubscriptionRequestedStore: RelaySubscriptionRequestedStore;
}>;

const sendFollowActivity = async (
  ctx: RequestContext<unknown>,
  relay: Relay,
  followUri: RelayFollowUri,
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
    createRelayFollow(actorUri, followUri),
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

  const findRelay = async ({ actorUri, inboxUrl }: Pick<Relay, 'actorUri' | 'inboxUrl'>) =>
    (await relayResolverByActorUri.resolve({ actorUri })).val
      ?? (await relayResolverByInboxUrl.resolve({ inboxUrl })).val;

  const prepareRequest = async (
    { relayActorUri, ctx }: Input,
    followUri: RelayFollowUri,
  ): Promise<
    Result<Readonly<{ event: RelaySubscriptionRequested; from: Relay | undefined }>, RelayActorLookupError>
  > => {
    const listed = (await relayResolverByActorUri.resolve({ actorUri: relayActorUri })).val;
    if (listed !== undefined) {
      return Result.ok({
        event: Relay.resubscribe(listed, { actorUri: listed.actorUri, followUri }, now),
        from: listed,
      });
    }
    const actor = await lookupRelayActor(ctx, relayActorUri);
    if (!actor.ok) return actor;
    const from = await findRelay(actor.val);
    return Result.ok({
      event: from === undefined
        ? Relay.requestSubscription({ relayId: RelayId.generate(), ...actor.val, createdAt: now, followUri }, now)
        : Relay.resubscribe(from, { actorUri: actor.val.actorUri, followUri }, now),
      from,
    });
  };

  const run = async (input: Input) => {
    const followUri = newRelayFollowUri(input.ctx.getActorUri(INSTANCE_ACTOR_IDENTIFIER).origin);
    const prepared = await prepareRequest(input, followUri);
    if (!prepared.ok) return prepared;
    const { event, from } = prepared.val;
    const stored = await relaySubscriptionRequestedStore.store(event, from);
    if (!stored.ok) {
      const current = await findRelay(event.aggregateState);
      return current === undefined ? stored : Result.ok(current);
    }
    await sendFollowActivity(input.ctx, event.aggregateState, followUri);
    return Result.ok(event.aggregateState);
  };

  return { run };
};

export const SubscribeRelayUseCase = {
  create,
} as const;
