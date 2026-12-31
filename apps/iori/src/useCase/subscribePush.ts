import { RA } from '@iwasa-kosui/result';

import { Instant } from '../domain/instant/instant.ts';
import {
  PushSubscription,
  type PushSubscriptionCreatedStore,
  type PushSubscriptionCredential,
  type PushSubscriptionCredentialRevokedError,
  type PushSubscriptionResolverByEndpoint,
} from '../domain/pushSubscription/pushSubscription.ts';
import { PushSubscriptionId } from '../domain/pushSubscription/pushSubscriptionId.ts';
import type { UserNotFoundError, UserResolver } from '../domain/user/user.ts';
import type { UserId } from '../domain/user/userId.ts';
import { resolveUserWith } from './helper/resolve.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  userId: UserId;
  credential: PushSubscriptionCredential;
  endpoint: string;
  p256dhKey: string;
  authKey: string;
}>;

type Ok = Readonly<{
  subscription: PushSubscription;
}>;

export type AlreadySubscribedError = Readonly<{
  type: 'AlreadySubscribedError';
  message: string;
}>;

export const AlreadySubscribedError = {
  create: (): AlreadySubscribedError => ({
    type: 'AlreadySubscribedError',
    message: 'This endpoint is already subscribed.',
  }),
} as const;

type Err = UserNotFoundError | AlreadySubscribedError | PushSubscriptionCredentialRevokedError;

export type SubscribePushUseCase = UseCase<Input, Ok, Err>;

type Deps = Readonly<{
  userResolver: UserResolver;
  pushSubscriptionCreatedStore: PushSubscriptionCreatedStore;
  pushSubscriptionResolverByEndpoint: PushSubscriptionResolverByEndpoint;
}>;

const create = (deps: Deps): SubscribePushUseCase => {
  const now = Instant.now();
  const resolveUser = resolveUserWith(deps.userResolver);

  const run = async (input: Input) =>
    RA.flow(
      RA.ok(input),
      RA.andBind('user', ({ userId }) => resolveUser(userId)),
      RA.andBind('existing', ({ endpoint }) => deps.pushSubscriptionResolverByEndpoint.resolve(endpoint)),
      RA.andThen(({ existing, ...rest }) => {
        if (existing) {
          return RA.err(AlreadySubscribedError.create());
        }
        return RA.ok(rest);
      }),
      RA.bind('created', ({ user, endpoint, p256dhKey, authKey }) => {
        const subscription: PushSubscription = {
          subscriptionId: PushSubscriptionId.generate(),
          userId: user.id,
          endpoint,
          p256dhKey,
          authKey,
        };
        return PushSubscription.createSubscription(subscription, now);
      }),
      RA.andThrough(({ created, credential }) => deps.pushSubscriptionCreatedStore.store({ created, credential })),
      RA.map(({ created }) => ({ subscription: created.aggregateState })),
    );

  return { run };
};

export const SubscribePushUseCase = {
  create,
} as const;
