import type { RA } from '@iwasa-kosui/result';
import z from 'zod/v4';

import { AggregateEvent, type DomainEvent } from '../aggregate/event.ts';
import type { Agg } from '../aggregate/index.ts';
import type { PasswordNotSetError } from '../authentication/accountAuthentication.ts';
import type { Instant } from '../instant/instant.ts';
import type { SessionStarted } from '../session/session.ts';
import { UserId } from '../user/userId.ts';
import { HashedPassword } from './password.ts';

const zodType = z.object({
  userId: UserId.zodType,
  hashedPassword: HashedPassword.zodType,
}).describe('UserPassword');

export type UserPassword = z.output<typeof zodType>;

export type UserPasswordAggregate = Agg.Aggregate<UserId, 'userPassword', UserPassword>;
export type UserPasswordEvent<
  TAggregateState extends Agg.InferState<UserPasswordAggregate> | undefined,
  TEventName extends string,
  TEventPayload extends Record<string, unknown>,
> = DomainEvent<UserPasswordAggregate, TAggregateState, TEventName, TEventPayload>;

export const UserPasswordEvent = AggregateEvent.createFactory<UserPasswordAggregate>('userPassword');
export type UserPasswordSet = UserPasswordEvent<UserPassword, 'userPassword.set', UserPassword>;

type PasswordOwner = Readonly<{ userId: UserId }>;

export type UserPasswordRemoved = UserPasswordEvent<undefined, 'userPassword.removed', PasswordOwner>;
export type UserPasswordRestored = UserPasswordEvent<undefined, 'userPassword.restored', PasswordOwner>;

const removed = (now: Instant) => (userId: UserId): UserPasswordRemoved =>
  UserPasswordEvent.create(userId, undefined, 'userPassword.removed', { userId }, now);

const restored = (now: Instant) => (userId: UserId): UserPasswordRestored =>
  UserPasswordEvent.create(userId, undefined, 'userPassword.restored', { userId }, now);

const setUserPassword = (now: Instant) => (payload: UserPassword): UserPasswordSet =>
  UserPasswordEvent.create(
    payload.userId,
    payload,
    'userPassword.set',
    payload,
    now,
  );

export const UserPassword = {
  zodType,
  setUserPassword,
  removed,
  restored,
} as const;

export type UserPasswordResolver = Agg.Resolver<UserId, UserPassword | undefined>;

/** 検証の後にパスワードが削除や変更をされた場合は、セッションを作らない */
export type PasswordSessionStartedStore = Readonly<{
  store: (sessionStarted: SessionStarted, verified: UserPassword) => RA<void, PasswordNotSetError>;
}>;
