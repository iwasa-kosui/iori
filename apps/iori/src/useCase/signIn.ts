import type { Context } from '@fedify/fedify';
import { RA } from '@iwasa-kosui/result';

import { Instant } from '../domain/instant/instant.ts';
import type { Argon2idDerive } from '../domain/password/argon2idDerive.ts';
import { Password } from '../domain/password/password.ts';
import type { PasswordSessionStartedStore, UserPasswordResolver } from '../domain/password/userPassword.ts';
import { RecoveryAttemptPolicy } from '../domain/recoveryCode/recoverySignIn.ts';
import { Session } from '../domain/session/session.ts';
import type { SessionId } from '../domain/session/sessionId.ts';
import type { UserResolverByUsername } from '../domain/user/user.ts';
import type { Username } from '../domain/user/username.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{
  username: Username;
  password: Password;
  ctx: Context<unknown>;
}>;

type Ok = Readonly<{
  sessionId: SessionId;
}>;

type UsernameOrPasswordInvalid = Readonly<{
  type: 'UsernameOrPasswordInvalid';
  message: string;
  detail: {
    username: Username;
  };
}>;

const UsernameOrPasswordInvalid = {
  create: (username: Username): UsernameOrPasswordInvalid => ({
    type: 'UsernameOrPasswordInvalid',
    message: 'Username or password is invalid.',
    detail: { username },
  }),
} as const;

type SignInUseCase = UseCase<
  Input,
  Ok,
  UsernameOrPasswordInvalid
>;

export type SignInDeps = Readonly<{
  userResolverByUsername: UserResolverByUsername;
  userPasswordResolver: UserPasswordResolver;
  sessionStartedStore: PasswordSessionStartedStore;
  argon2idDerive: Argon2idDerive;
}>;

const create = ({
  userResolverByUsername,
  userPasswordResolver,
  sessionStartedStore,
  argon2idDerive,
}: SignInDeps): SignInUseCase => {
  const now = Instant.now();
  const run = async (input: Input) =>
    RA.flow(
      RA.ok(input),
      RA.andBind('found', ({ username }) => userResolverByUsername.resolve(username)),
      // 利用者やパスワードが無くても同じ問い合わせと導出をして、応答の時間をそろえる
      RA.andBind(
        'userPassword',
        ({ found }) => userPasswordResolver.resolve(found?.id ?? RecoveryAttemptPolicy.unknownUserId),
      ),
      RA.andThen(async ({ found, userPassword }) => {
        const isPasswordValid = await Password.verifyStoredPassword(argon2idDerive)(
          userPassword?.hashedPassword,
          input.password,
        );
        return found !== undefined && userPassword !== undefined && isPasswordValid
          ? RA.ok({ user: found, verified: userPassword })
          : RA.err(UsernameOrPasswordInvalid.create(input.username));
      }),
      RA.bind('sessionStarted', ({ user }) =>
        Session.startSession(now)({
          userId: user.id,
          expires: Instant.addDuration(now, 1000 * 60 * 60 * 24 * 7), // 7 days
        })),
      RA.andThrough(({ sessionStarted, verified }) =>
        RA.flow(
          sessionStartedStore.store(sessionStarted, verified),
          RA.mapErr(() => UsernameOrPasswordInvalid.create(input.username)),
        )
      ),
      RA.bind('sessionId', ({ sessionStarted }) => sessionStarted.aggregateState.sessionId),
    );

  return { run };
};

export const createSignInUseCase = (deps: SignInDeps): SignInUseCase => create(deps);

export const SignInUseCase = {
  create,
} as const;
