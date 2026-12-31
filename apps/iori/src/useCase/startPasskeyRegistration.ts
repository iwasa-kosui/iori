import { RA } from '@iwasa-kosui/result';
import { generateRegistrationOptions, type PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/server';

import { InvalidPasskeyProofError } from '../domain/authentication/passkeyProof.ts';
import { Instant } from '../domain/instant/instant.ts';
import type { PasskeyCredentialsResolverByUserId } from '../domain/passkey/passkeyCredential.ts';
import { WebAuthnChallenge, type WebAuthnChallengeIssuedStore } from '../domain/passkey/webAuthnChallenge.ts';
import type { WebAuthnChallengeId } from '../domain/passkey/webAuthnChallengeId.ts';
import {
  RecoveryRegistrationGrant,
  type RecoveryRegistrationGrantResolver,
} from '../domain/recoveryCode/recoverySignIn.ts';
import type { SessionId } from '../domain/session/sessionId.ts';
import type { UserResolver } from '../domain/user/user.ts';
import type { UserNotFoundError } from '../domain/user/user.ts';
import type { UserId } from '../domain/user/userId.ts';
import { resolveUserWith } from './helper/resolve.ts';
import type { UseCase } from './useCase.ts';
import type { IdentityProof, VerifyIdentityUseCase } from './verifyIdentity.ts';

export type RegistrationProof = IdentityProof | Readonly<{ kind: 'recovery' }>;

type Input = Readonly<{
  userId: UserId;
  sessionId: SessionId;
  proof: RegistrationProof;
}>;

type Ok = Readonly<{
  options: PublicKeyCredentialCreationOptionsJSON;
  challengeId: WebAuthnChallengeId;
}>;

export type InvalidPassword = Readonly<{
  type: 'InvalidPassword';
  message: string;
  detail: {
    userId: UserId;
  };
}>;

export const InvalidPassword = {
  create: (userId: UserId): InvalidPassword => ({
    type: 'InvalidPassword',
    message: 'Password is invalid.',
    detail: { userId },
  }),
} as const;

export type StartPasskeyRegistrationUseCase = UseCase<
  Input,
  Ok,
  InvalidPassword | InvalidPasskeyProofError | UserNotFoundError
>;

export type StartPasskeyRegistrationDeps = Readonly<{
  userResolver: UserResolver;
  verifyIdentity: VerifyIdentityUseCase;
  recoveryRegistrationGrantResolver: RecoveryRegistrationGrantResolver;
  passkeyCredentialsResolverByUserId: PasskeyCredentialsResolverByUserId;
  webAuthnChallengeIssuedStore: WebAuthnChallengeIssuedStore;
  rpId: string;
}>;

const RP_NAME = 'iori';

const create = ({
  userResolver,
  verifyIdentity,
  recoveryRegistrationGrantResolver,
  passkeyCredentialsResolverByUserId,
  webAuthnChallengeIssuedStore,
  rpId,
}: StartPasskeyRegistrationDeps): StartPasskeyRegistrationUseCase => {
  const authorize = async (
    { userId, sessionId, proof }: Input,
  ): RA<void, InvalidPassword | InvalidPasskeyProofError> => {
    if (proof.kind === 'recovery') {
      const grant = (await recoveryRegistrationGrantResolver.resolve(sessionId)).val;
      return RecoveryRegistrationGrant.isActiveFor(grant, { sessionId, userId }, Instant.now())
        ? RA.ok(undefined)
        : RA.err(InvalidPasskeyProofError.create());
    }
    const verified = await verifyIdentity.run({ userId, purpose: 'addPasskey', proof });
    if (verified.ok) return RA.ok(undefined);
    return RA.err(proof.kind === 'password' ? InvalidPassword.create(userId) : InvalidPasskeyProofError.create());
  };

  const run = async (input: Input) => {
    const now = Instant.now();
    return RA.flow(
      RA.ok(input),
      RA.andBind('user', ({ userId }) => resolveUserWith(userResolver)(userId)),
      RA.andThrough((context) => authorize(context)),
      RA.andBind('credentials', ({ userId }) => passkeyCredentialsResolverByUserId.resolve(userId)),
      RA.bind('options', ({ user, credentials }) =>
        generateRegistrationOptions({
          rpName: RP_NAME,
          rpID: rpId,
          userName: user.username,
          userID: new TextEncoder().encode(user.id),
          attestationType: 'none',
          excludeCredentials: credentials.map(({ credentialId, transports }) => ({
            id: credentialId,
            transports: [...transports],
          })),
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        })),
      RA.bind(
        'issued',
        ({ userId, options }) =>
          WebAuthnChallenge.issue(now)({ challenge: options.challenge, purpose: 'registration', userId }),
      ),
      RA.andThrough(({ issued }) => webAuthnChallengeIssuedStore.store(issued)),
      RA.map(({ options, issued }) => ({ options, challengeId: issued.aggregateState.challengeId })),
    );
  };

  return { run };
};

export const StartPasskeyRegistrationUseCase = {
  create,
} as const;
