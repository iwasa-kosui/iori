import type { RA } from '@iwasa-kosui/result';
import z from 'zod/v4';

import { Schema } from '../../helper/schema.ts';
import { AggregateEvent, type DomainEvent } from '../aggregate/event.ts';
import type { Agg } from '../aggregate/index.ts';
import type { Instant } from '../instant/instant.ts';
import type { AccessTokenId } from '../oauth/ids.ts';
import type { SessionId } from '../session/sessionId.ts';
import { UserId } from '../user/userId.ts';
import { PushSubscriptionId } from './pushSubscriptionId.ts';

const pushSubscriptionZodType = z
  .object({
    subscriptionId: PushSubscriptionId.zodType,
    userId: UserId.zodType,
    endpoint: z.url(),
    p256dhKey: z.string().min(1),
    authKey: z.string().min(1),
  })
  .describe('PushSubscription');

export type PushSubscription = z.output<typeof pushSubscriptionZodType>;
const schema = Schema.create<PushSubscription, z.input<typeof pushSubscriptionZodType>>(
  pushSubscriptionZodType,
);

export type PushSubscriptionAggregateId = Readonly<{
  subscriptionId: PushSubscriptionId;
}>;
export type PushSubscriptionAggregate = Agg.Aggregate<
  PushSubscriptionAggregateId,
  'pushSubscription',
  PushSubscription
>;

const toAggregateId = (subscription: PushSubscription): PushSubscriptionAggregateId => ({
  subscriptionId: subscription.subscriptionId,
});

type PushSubscriptionEvent<
  TAggregateState extends Agg.InferState<PushSubscriptionAggregate> | undefined,
  TEventName extends string,
  TEventPayload extends Record<string, unknown>,
> = DomainEvent<PushSubscriptionAggregate, TAggregateState, TEventName, TEventPayload>;

const PushSubscriptionEvent = AggregateEvent.createFactory<PushSubscriptionAggregate>('pushSubscription');

// 購読作成イベント
export type PushSubscriptionCreated = PushSubscriptionEvent<
  PushSubscription,
  'pushSubscription.created',
  PushSubscription
>;

const createSubscription = (
  subscription: PushSubscription,
  now: Instant,
): PushSubscriptionCreated => {
  return PushSubscriptionEvent.create(
    toAggregateId(subscription),
    subscription,
    'pushSubscription.created',
    subscription,
    now,
  );
};

// 購読削除イベント
export type PushSubscriptionDeletedPayload = Readonly<{
  subscriptionId: PushSubscriptionId;
}>;

export type PushSubscriptionDeleted = PushSubscriptionEvent<
  undefined,
  'pushSubscription.deleted',
  PushSubscriptionDeletedPayload
>;

const deleteSubscription = (
  subscriptionId: PushSubscriptionId,
  now: Instant,
): PushSubscriptionDeleted => {
  return PushSubscriptionEvent.create(
    { subscriptionId },
    undefined,
    'pushSubscription.deleted',
    { subscriptionId },
    now,
  );
};

/** 購読を要求した認証 */
export type PushSubscriptionCredential =
  | Readonly<{ kind: 'session'; sessionId: SessionId }>
  | Readonly<{ kind: 'accessToken'; accessTokenId: AccessTokenId }>;

export type PushSubscriptionCredentialRevokedError = Readonly<{
  type: 'PushSubscriptionCredentialRevokedError';
  message: string;
}>;
export const PushSubscriptionCredentialRevokedError = {
  create: (): PushSubscriptionCredentialRevokedError => ({
    type: 'PushSubscriptionCredentialRevokedError',
    message: 'The session or access token has been revoked.',
  }),
} as const;

/** 購読の途中で失効した認証の購読は保存しない */
export type PushSubscriptionCreatedStore = Readonly<{
  store: (
    creation: Readonly<{ created: PushSubscriptionCreated; credential: PushSubscriptionCredential }>,
  ) => RA<void, PushSubscriptionCredentialRevokedError>;
}>;
export type PushSubscriptionsResolverByUserId = Agg.Resolver<UserId, PushSubscription[]>;
export type PushSubscriptionResolverByEndpoint = Agg.Resolver<string, PushSubscription | undefined>;

/** ほかの利用者の購読は、無いものとして扱う */
const registrationFor = (subscription: PushSubscription | undefined, userId: UserId) =>
  subscription?.userId === userId ? 'registered' as const : 'absent' as const;

export type PushRegistration = ReturnType<typeof registrationFor>;

export const PushSubscription = {
  ...schema,
  createSubscription,
  deleteSubscription,
  toAggregateId,
  registrationFor,
} as const;
