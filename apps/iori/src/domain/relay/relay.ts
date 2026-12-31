import { Result, type ResultAsync } from '@iwasa-kosui/result';
import z from 'zod/v4';

import { Schema } from '../../helper/schema.ts';
import { AggregateEvent, type DomainEvent } from '../aggregate/event.ts';
import type { Agg } from '../aggregate/index.ts';
import { Instant } from '../instant/instant.ts';
import { RelayId } from './relayId.ts';
import { RelayActorUri, RelayFollowUri, RelayInboxUrl } from './relayUri.ts';

const RelayStatus = {
  Pending: 'pending',
  Accepted: 'accepted',
  Rejected: 'rejected',
  Unsubscribed: 'unsubscribed',
} as const;

const base = {
  relayId: RelayId.zodType,
  inboxUrl: RelayInboxUrl.zodType,
  actorUri: RelayActorUri.zodType,
  createdAt: Instant.zodType,
  // null は、id を記録する前に購読したリレー
  followUri: z.nullable(RelayFollowUri.zodType),
  lastUnsubscribedAt: z.nullable(Instant.zodType),
};
const pendingType = z.object({ ...base, status: z.literal(RelayStatus.Pending), acceptedAt: z.null() });
const acceptedType = z.object({ ...base, status: z.literal(RelayStatus.Accepted), acceptedAt: Instant.zodType });
const rejectedType = z.object({ ...base, status: z.literal(RelayStatus.Rejected), acceptedAt: z.null() });
const unsubscribedType = z.object({
  ...base,
  status: z.literal(RelayStatus.Unsubscribed),
  acceptedAt: z.nullable(Instant.zodType),
  lastUnsubscribedAt: Instant.zodType,
});
const zodType = z
  .discriminatedUnion('status', [pendingType, acceptedType, rejectedType, unsubscribedType])
  .describe('Relay');
const schema = Schema.create<z.output<typeof zodType>, z.input<typeof zodType>>(
  zodType,
);

export type PendingRelay = Readonly<z.output<typeof pendingType>>;
export type AcceptedRelay = Readonly<z.output<typeof acceptedType>>;
export type RejectedRelay = Readonly<z.output<typeof rejectedType>>;
export type UnsubscribedRelay = Readonly<z.output<typeof unsubscribedType>>;
export type SubscribedRelay = PendingRelay | AcceptedRelay | RejectedRelay;
export type Relay = SubscribedRelay | UnsubscribedRelay;
export type RelayAggregateId = Readonly<{
  relayId: RelayId;
}>;
export type RelayAggregate = Agg.Aggregate<RelayAggregateId, 'relay', Relay>;
const toAggregateId = (relay: Relay): RelayAggregateId => ({
  relayId: relay.relayId,
});

type RelayEvent<
  TAggregateState extends Agg.InferState<RelayAggregate> | undefined,
  TEventName extends string,
  TEventPayload extends Record<string, unknown>,
> = DomainEvent<RelayAggregate, TAggregateState, TEventName, TEventPayload>;
const RelayEvent = AggregateEvent.createFactory<RelayAggregate>('relay');

export type RelaySubscriptionRequested = RelayEvent<
  PendingRelay,
  'relay.subscriptionRequested',
  PendingRelay
>;
export type RelaySubscriptionAccepted = RelayEvent<
  AcceptedRelay,
  'relay.subscriptionAccepted',
  { relayId: RelayId; acceptedAt: Instant }
>;
export type RelayUnsubscribed = RelayEvent<
  UnsubscribedRelay,
  'relay.unsubscribed',
  { relayId: RelayId; unsubscribedAt: Instant }
>;

const isSubscribed = (relay: Relay): relay is SubscribedRelay => relay.status !== RelayStatus.Unsubscribed;

const isAccepted = (relay: Relay): relay is AcceptedRelay => relay.status === RelayStatus.Accepted;

const requested = (relay: PendingRelay, now: Instant): RelaySubscriptionRequested =>
  RelayEvent.create(
    toAggregateId(relay),
    relay,
    'relay.subscriptionRequested',
    relay,
    now,
  );

const requestSubscription = (
  payload: Pick<PendingRelay, 'relayId' | 'inboxUrl' | 'actorUri' | 'createdAt' | 'followUri'>,
  now: Instant,
): RelaySubscriptionRequested =>
  requested({ ...payload, status: RelayStatus.Pending, acceptedAt: null, lastUnsubscribedAt: null }, now);

const resubscribe = (
  relay: UnsubscribedRelay,
  payload: Pick<PendingRelay, 'inboxUrl' | 'followUri'>,
  now: Instant,
): RelaySubscriptionRequested =>
  requested({ ...relay, ...payload, status: RelayStatus.Pending, acceptedAt: null, createdAt: now }, now);

// 解除の前に送った Follow への Accept で、再び追加したリレーを承認済みにしない
const awaitingAcceptance = (
  relay: Relay,
  followUri: RelayFollowUri | undefined,
): Result<PendingRelay | RejectedRelay, RelayNotAwaitingAcceptanceError> => {
  const answersAnotherFollow = followUri !== undefined && relay.followUri !== null && followUri !== relay.followUri;
  return (relay.status === RelayStatus.Pending || relay.status === RelayStatus.Rejected) && !answersAnotherFollow
    ? Result.ok(relay)
    : Result.err(RelayNotAwaitingAcceptanceError.create(relay));
};

const acceptSubscription = (
  relay: PendingRelay | RejectedRelay,
  now: Instant,
): RelaySubscriptionAccepted => {
  const acceptedRelay: AcceptedRelay = {
    ...relay,
    status: RelayStatus.Accepted,
    acceptedAt: now,
  };
  return RelayEvent.create(
    toAggregateId(acceptedRelay),
    acceptedRelay,
    'relay.subscriptionAccepted',
    { relayId: relay.relayId, acceptedAt: now },
    now,
  );
};

const unsubscribe = (relay: SubscribedRelay, now: Instant): RelayUnsubscribed => {
  const unsubscribedRelay: UnsubscribedRelay = {
    ...relay,
    status: RelayStatus.Unsubscribed,
    lastUnsubscribedAt: now,
  };
  return RelayEvent.create(
    toAggregateId(relay),
    unsubscribedRelay,
    'relay.unsubscribed',
    { relayId: relay.relayId, unsubscribedAt: now },
    now,
  );
};

// 転送された投稿は送り元のリレーが分からないので、解除より前の投稿は解除したリレーのものとして扱う
const isForwardableSince = (publishedAt: Instant | undefined, lastUnsubscribedAt: Instant | undefined) =>
  publishedAt === undefined || lastUnsubscribedAt === undefined || publishedAt > lastUnsubscribedAt;

export type RelayUnsubscriptionOutcome = Readonly<{ type: 'unsubscribed' }> | Readonly<{ type: 'alreadyUnsubscribed' }>;

export type RelaySubscriptionRequestedStore = Agg.Store<RelaySubscriptionRequested>;
export type RelaySubscriptionAcceptedStore = Agg.SingleEventStore<RelaySubscriptionAccepted>;
export type RelayUnsubscribedStore = Readonly<{
  store: (event: RelayUnsubscribed) => ResultAsync<RelayUnsubscriptionOutcome, never>;
}>;

export type RelayResolver = Agg.Resolver<{ relayId: RelayId }, Relay | undefined>;
export type RelayResolverByActorUri = Agg.Resolver<{ actorUri: RelayActorUri }, Relay | undefined>;
export type AcceptedRelaysResolver = Agg.Resolver<void, readonly Relay[]>;
export type AllRelaysResolver = Agg.Resolver<void, readonly SubscribedRelay[]>;
export type RelayLastUnsubscribedAtResolver = Agg.Resolver<void, Instant | undefined>;

export const Relay = {
  ...schema,
  Status: RelayStatus,
  isSubscribed,
  isAccepted,
  requestSubscription,
  resubscribe,
  awaitingAcceptance,
  acceptSubscription,
  unsubscribe,
  isForwardableSince,
  toAggregateId,
} as const;

export type RelayNotAwaitingAcceptanceError = Readonly<{
  type: 'RelayNotAwaitingAcceptanceError';
  message: string;
  detail: {
    relayId: RelayId;
    status: Relay['status'];
  };
}>;

export const RelayNotAwaitingAcceptanceError = {
  create: ({ relayId, status }: Relay): RelayNotAwaitingAcceptanceError => ({
    type: 'RelayNotAwaitingAcceptanceError',
    message: `The relay "${relayId}" is not awaiting this acceptance.`,
    detail: { relayId, status },
  }),
} as const;

export type RelayAlreadyExistsError = Readonly<{
  type: 'RelayAlreadyExistsError';
  message: string;
  detail: {
    actorUri: string;
  };
}>;

export const RelayAlreadyExistsError = {
  create: ({ actorUri }: { actorUri: string }): RelayAlreadyExistsError => ({
    type: 'RelayAlreadyExistsError',
    message: `A relay with actor URI "${actorUri}" already exists.`,
    detail: { actorUri },
  }),
} as const;

export type RelayNotFoundError = Readonly<{
  type: 'RelayNotFoundError';
  message: string;
  detail: {
    relayId?: RelayId;
    actorUri?: string;
  };
}>;

export const RelayNotFoundError = {
  create: (detail: { relayId?: RelayId; actorUri?: string }): RelayNotFoundError => ({
    type: 'RelayNotFoundError',
    message: detail.relayId
      ? `A relay with ID "${detail.relayId}" was not found.`
      : `A relay with actor URI "${detail.actorUri}" was not found.`,
    detail,
  }),
} as const;

export type RelayActorLookupError = Readonly<{
  type: 'RelayActorLookupError';
  message: string;
  detail: {
    actorUri: string;
  };
}>;

export const RelayActorLookupError = {
  create: ({ actorUri }: { actorUri: string }): RelayActorLookupError => ({
    type: 'RelayActorLookupError',
    message: `Failed to lookup relay actor at "${actorUri}".`,
    detail: { actorUri },
  }),
} as const;
