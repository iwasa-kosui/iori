import { RA } from '@iwasa-kosui/result';

import {
  type PushRegistration,
  PushSubscription,
  type PushSubscriptionResolverByEndpoint,
} from '../domain/pushSubscription/pushSubscription.ts';
import type { UserId } from '../domain/user/userId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{ userId: UserId; endpoint: string }>;

export type GetPushRegistrationUseCase = UseCase<Input, Readonly<{ registration: PushRegistration }>, never>;

type Deps = Readonly<{ pushSubscriptionResolverByEndpoint: PushSubscriptionResolverByEndpoint }>;

const create = ({ pushSubscriptionResolverByEndpoint }: Deps): GetPushRegistrationUseCase => ({
  run: async ({ userId, endpoint }) =>
    RA.flow(
      pushSubscriptionResolverByEndpoint.resolve(endpoint),
      RA.map((subscription) => ({ registration: PushSubscription.registrationFor(subscription, userId) })),
    ),
});

export const GetPushRegistrationUseCase = { create } as const;
