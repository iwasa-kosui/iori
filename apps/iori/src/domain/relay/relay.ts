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
  acceptedAt: z.nullable(Instant.zodType),
  // null は、Follow の id を保存する前に購読したリレー
  followUri: z.nullable(RelayFollowUri.zodType),
};
const pendingType = z.object({ ...base, status: z.literal(RelayStatus.Pending) });
const acceptedType = z.object({ ...base, status: z.literal(RelayStatus.Accepted) });
const rejectedType = z.object({ ...base, status: z.literal(RelayStatus.Rejected) });
const unsubscribedType = z.object({ ...base, status: z.literal(RelayStatus.Unsubscribed) });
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
  PendingRelay | AcceptedRelay,
  'relay.subscriptionRequested',
  PendingRelay | AcceptedRelay
>;
export type RelaySubscriptionAccepted = RelayEvent<
  AcceptedRelay,
  'relay.subscriptionAccepted',
  { relayId: RelayId; acceptedAt: Instant }
>;
export type RelayUnsubscribed = RelayEvent<
  UnsubscribedRelay,
  'relay.unsubscribed',
  { relayId: RelayId }
>;
export type RelayDeleted = RelayEvent<
  undefined,
  'relay.deleted',
  { relayId: RelayId }
>;

const isSubscribed = (relay: Relay): relay is SubscribedRelay => relay.status !== RelayStatus.Unsubscribed;

const requested = (relay: PendingRelay | AcceptedRelay, now: Instant): RelaySubscriptionRequested =>
  RelayEvent.create(
    toAggregateId(relay),
    relay,
    'relay.subscriptionRequested',
    relay,
    now,
  );

const requestSubscription = (
  payload: Omit<PendingRelay, 'status' | 'acceptedAt'>,
  now: Instant,
): RelaySubscriptionRequested => requested({ ...payload, status: RelayStatus.Pending, acceptedAt: null }, now);

const resubscribe = (
  relay: Relay,
  { actorUri, followUri }: Readonly<{ actorUri: RelayActorUri; followUri: RelayFollowUri }>,
  now: Instant,
): RelaySubscriptionRequested =>
  requested(
    relay.status === RelayStatus.Accepted && relay.actorUri === actorUri
      ? { ...relay, followUri }
      : { ...relay, actorUri, followUri, status: RelayStatus.Pending, acceptedAt: null },
    now,
  );

const acceptSubscription = (
  relay: Relay,
  followUri: RelayFollowUri | undefined,
  now: Instant,
): Result<RelaySubscriptionAccepted, RelayNotAwaitingAcceptanceError> => {
  const isAwaiting = relay.status === RelayStatus.Pending || relay.status === RelayStatus.Rejected;
  const answersOldFollow = followUri !== undefined && relay.followUri !== null && followUri !== relay.followUri;
  if (!isAwaiting || answersOldFollow) return Result.err(RelayNotAwaitingAcceptanceError.create(relay));
  const acceptedRelay: AcceptedRelay = {
    ...relay,
    status: RelayStatus.Accepted,
    acceptedAt: now,
  };
  return Result.ok(RelayEvent.create(
    toAggregateId(acceptedRelay),
    acceptedRelay,
    'relay.subscriptionAccepted',
    { relayId: relay.relayId, acceptedAt: now },
    now,
  ));
};

const unsubscribe = (relay: SubscribedRelay, now: Instant): RelayUnsubscribed => {
  const unsubscribedRelay: UnsubscribedRelay = { ...relay, status: RelayStatus.Unsubscribed };
  return RelayEvent.create(
    toAggregateId(relay),
    unsubscribedRelay,
    'relay.unsubscribed',
    { relayId: relay.relayId },
    now,
  );
};

const deleteRelay = (relay: Relay, now: Instant): Result<RelayDeleted, RelayStillSubscribedError> =>
  isSubscribed(relay)
    ? Result.err(RelayStillSubscribedError.create(relay))
    : Result.ok(RelayEvent.create(
      toAggregateId(relay),
      undefined,
      'relay.deleted',
      { relayId: relay.relayId },
      now,
    ));

/** from を読み込んだ後に行が変わっていたら、更新もイベントの記録もしない */
type RelayTransitionStore<TEvent, TFrom = Relay> = Readonly<{
  store: (event: TEvent, from: TFrom) => ResultAsync<void, RelayChangedError>;
}>;
export type RelaySubscriptionRequestedStore = RelayTransitionStore<RelaySubscriptionRequested, Relay | undefined>;
export type RelaySubscriptionAcceptedStore = RelayTransitionStore<RelaySubscriptionAccepted>;
export type RelayUnsubscribedStore = RelayTransitionStore<RelayUnsubscribed>;
export type RelayDeletedStore = RelayTransitionStore<RelayDeleted>;

export type RelayResolver = Agg.Resolver<{ relayId: RelayId }, Relay | undefined>;
export type RelayResolverByActorUri = Agg.Resolver<{ actorUri: string }, Relay | undefined>;
export type RelayResolverByInboxUrl = Agg.Resolver<{ inboxUrl: RelayInboxUrl }, Relay | undefined>;
export type AcceptedRelaysResolver = Agg.Resolver<void, readonly Relay[]>;
export type AllRelaysResolver = Agg.Resolver<void, readonly Relay[]>;

export const Relay = {
  ...schema,
  Status: RelayStatus,
  isSubscribed,
  requestSubscription,
  resubscribe,
  acceptSubscription,
  unsubscribe,
  deleteRelay,
  toAggregateId,
} as const;

type RelayStateError<TType> = Readonly<{
  type: TType;
  message: string;
  detail: Pick<Relay, 'relayId' | 'status'>;
}>;

export type RelayNotAwaitingAcceptanceError = RelayStateError<'RelayNotAwaitingAcceptanceError'>;

export const RelayNotAwaitingAcceptanceError = {
  create: ({ relayId, status }: Relay): RelayNotAwaitingAcceptanceError => ({
    type: 'RelayNotAwaitingAcceptanceError',
    message: `The relay "${relayId}" is not awaiting this acceptance.`,
    detail: { relayId, status },
  }),
} as const;

export type RelayStillSubscribedError = RelayStateError<'RelayStillSubscribedError'>;

export const RelayStillSubscribedError = {
  create: ({ relayId, status }: Relay): RelayStillSubscribedError => ({
    type: 'RelayStillSubscribedError',
    message: `The relay "${relayId}" must be unsubscribed before it is deleted.`,
    detail: { relayId, status },
  }),
} as const;

export type RelayChangedError = Readonly<{
  type: 'RelayChangedError';
  message: string;
  detail: RelayAggregateId;
}>;

export const RelayChangedError = {
  create: ({ relayId }: RelayAggregateId): RelayChangedError => ({
    type: 'RelayChangedError',
    message: `The relay "${relayId}" was changed by another operation.`,
    detail: { relayId },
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
