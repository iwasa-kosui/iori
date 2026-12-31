import { Result, type ResultAsync } from '@iwasa-kosui/result';
import z from 'zod/v4';

import { Schema } from '../../helper/schema.ts';
import { AggregateEvent, type DomainEvent } from '../aggregate/event.ts';
import type { Agg } from '../aggregate/index.ts';
import { Instant } from '../instant/instant.ts';
import { RelayId } from './relayId.ts';
import { RelayActorUri, RelayFollowUri, RelayInboxUrl, RelayKeyUri } from './relayUri.ts';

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
  // HTTP 署名の鍵の URL から送り元のリレーを見分ける
  keyUri: z.nullable(RelayKeyUri.zodType),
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
  // 送信中も日時が入り、送信に失敗すると null に戻る
  undoSentAt: z.nullable(Instant.zodType),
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
export type UndoFollowUnsentRelay = UnsubscribedRelay & Readonly<{ undoSentAt: null }>;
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
export type RelayFollowRenewed = RelayEvent<
  PendingRelay,
  'relay.followRenewed',
  { relayId: RelayId; followUri: RelayFollowUri }
>;
export type RelayUndoFollowSent = RelayEvent<
  UnsubscribedRelay,
  'relay.undoFollowSent',
  { relayId: RelayId; sentAt: Instant }
>;
export type RelayUndoFollowFailed = RelayEvent<
  UnsubscribedRelay,
  'relay.undoFollowFailed',
  { relayId: RelayId }
>;

const isSubscribed = (relay: Relay): relay is SubscribedRelay => relay.status !== RelayStatus.Unsubscribed;

const isAccepted = (relay: Relay): relay is AcceptedRelay => relay.status === RelayStatus.Accepted;

const isUndoFollowUnsent = (relay: Relay): relay is UndoFollowUnsentRelay =>
  relay.status === RelayStatus.Unsubscribed && relay.undoSentAt === null;

const requested = (relay: PendingRelay, now: Instant): RelaySubscriptionRequested =>
  RelayEvent.create(
    toAggregateId(relay),
    relay,
    'relay.subscriptionRequested',
    relay,
    now,
  );

const requestSubscription = (
  payload: Pick<PendingRelay, 'relayId' | 'inboxUrl' | 'actorUri' | 'createdAt' | 'followUri' | 'keyUri'>,
  now: Instant,
): RelaySubscriptionRequested =>
  requested({ ...payload, status: RelayStatus.Pending, acceptedAt: null, lastUnsubscribedAt: null }, now);

const resubscribe = (
  { undoSentAt: _, ...relay }: UnsubscribedRelay,
  payload: Pick<PendingRelay, 'actorUri' | 'inboxUrl' | 'followUri' | 'keyUri'>,
  now: Instant,
): RelaySubscriptionRequested =>
  requested({ ...relay, ...payload, status: RelayStatus.Pending, acceptedAt: null, createdAt: now }, now);

// 同じ id の Follow は受け取り済みとして無視されうるので、送り直すときは id を変える
const renewFollow = (
  relay: PendingRelay | RejectedRelay,
  followUri: RelayFollowUri,
  now: Instant,
): RelayFollowRenewed => {
  const renewed: PendingRelay = { ...relay, status: RelayStatus.Pending, followUri };
  return RelayEvent.create(
    toAggregateId(renewed),
    renewed,
    'relay.followRenewed',
    { relayId: relay.relayId, followUri },
    now,
  );
};

// 解除の前に送った Follow への Accept で、再び追加したリレーを承認済みにしない
const awaitingAcceptance = (
  relay: Relay,
  followUri: RelayFollowUri | undefined,
): Result<PendingRelay | RejectedRelay, RelayNotAwaitingAcceptanceError> => {
  // 解除していないリレーでは、送り直す前の Follow への Accept も承認になる
  const answersAnotherFollow = relay.lastUnsubscribedAt !== null && followUri !== undefined
    && relay.followUri !== null && followUri !== relay.followUri;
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

const unsubscribe = (
  relay: SubscribedRelay,
  { keyUri }: Pick<SubscribedRelay, 'keyUri'>,
  now: Instant,
): RelayUnsubscribed => {
  const unsubscribedRelay: UnsubscribedRelay = {
    ...relay,
    keyUri,
    status: RelayStatus.Unsubscribed,
    lastUnsubscribedAt: now,
    undoSentAt: now,
  };
  return RelayEvent.create(
    toAggregateId(relay),
    unsubscribedRelay,
    'relay.unsubscribed',
    { relayId: relay.relayId, unsubscribedAt: now },
    now,
  );
};

const sendUndoFollow = (relay: UndoFollowUnsentRelay, now: Instant): RelayUndoFollowSent => {
  const sent: UnsubscribedRelay = { ...relay, undoSentAt: now };
  return RelayEvent.create(
    toAggregateId(sent),
    sent,
    'relay.undoFollowSent',
    { relayId: relay.relayId, sentAt: now },
    now,
  );
};

const failUndoFollow = (relay: UnsubscribedRelay, now: Instant): RelayUndoFollowFailed => {
  const unsent: UnsubscribedRelay = { ...relay, undoSentAt: null };
  return RelayEvent.create(
    toAggregateId(unsent),
    unsent,
    'relay.undoFollowFailed',
    { relayId: relay.relayId },
    now,
  );
};

export type RelayUnsubscriptionOutcome = Readonly<{ type: 'unsubscribed' }> | Readonly<{ type: 'alreadyUnsubscribed' }>;

export type UndoFollowClaimOutcome = Readonly<{ type: 'claimed' }> | Readonly<{ type: 'alreadyClaimed' }>;

export type RelaySubscriptionRequestedStore = Agg.Store<RelaySubscriptionRequested>;
export type RelaySubscriptionAcceptedStore = Agg.SingleEventStore<RelaySubscriptionAccepted>;
export type RelayUnsubscribedStore = Readonly<{
  store: (event: RelayUnsubscribed) => ResultAsync<RelayUnsubscriptionOutcome, never>;
}>;

export type RelayFollowRenewedStore = Agg.SingleEventStore<RelayFollowRenewed>;
export type RelayUndoFollowSentStore = Readonly<{
  store: (event: RelayUndoFollowSent) => ResultAsync<UndoFollowClaimOutcome, never>;
}>;
export type RelayUndoFollowFailedStore = Agg.SingleEventStore<RelayUndoFollowFailed>;

export type RelayResolver = Agg.Resolver<{ relayId: RelayId }, Relay | undefined>;
export type RelayResolverByActorUri = Agg.Resolver<{ actorUri: RelayActorUri }, Relay | undefined>;
export type RelayResolverByInboxUrl = Agg.Resolver<{ inboxUrl: RelayInboxUrl }, Relay | undefined>;
export type RelayResolverByKeyUri = Agg.Resolver<{ keyUri: RelayKeyUri }, Relay | undefined>;
export type AcceptedRelaysResolver = Agg.Resolver<void, readonly Relay[]>;
export type AllRelaysResolver = Agg.Resolver<void, readonly SubscribedRelay[]>;

export const Relay = {
  ...schema,
  Status: RelayStatus,
  isSubscribed,
  isAccepted,
  isUndoFollowUnsent,
  requestSubscription,
  resubscribe,
  renewFollow,
  awaitingAcceptance,
  acceptSubscription,
  unsubscribe,
  sendUndoFollow,
  failUndoFollow,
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
