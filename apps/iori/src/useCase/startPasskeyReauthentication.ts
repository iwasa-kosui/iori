import { RA } from '@iwasa-kosui/result';
import { generateAuthenticationOptions, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';

import { PasskeyRequiredError } from '../domain/authentication/accountAuthentication.ts';
import { Instant } from '../domain/instant/instant.ts';
import type { PasskeyCredentialsResolverByUserId } from '../domain/passkey/passkeyCredential.ts';
import {
  type ReauthenticationPurpose,
  WebAuthnChallenge,
  type WebAuthnChallengeIssuedStore,
} from '../domain/passkey/webAuthnChallenge.ts';
import type { WebAuthnChallengeId } from '../domain/passkey/webAuthnChallengeId.ts';
import type { UserId } from '../domain/user/userId.ts';
import type { UseCase } from './useCase.ts';

type Input = Readonly<{ userId: UserId; purpose: ReauthenticationPurpose }>;

type Ok = Readonly<{
  options: PublicKeyCredentialRequestOptionsJSON;
  challengeId: WebAuthnChallengeId;
}>;

export type StartPasskeyReauthenticationUseCase = UseCase<Input, Ok, PasskeyRequiredError>;

export type StartPasskeyReauthenticationDeps = Readonly<{
  passkeyCredentialsResolverByUserId: PasskeyCredentialsResolverByUserId;
  webAuthnChallengeIssuedStore: WebAuthnChallengeIssuedStore;
  rpId: string;
}>;

const create = ({
  passkeyCredentialsResolverByUserId,
  webAuthnChallengeIssuedStore,
  rpId,
}: StartPasskeyReauthenticationDeps): StartPasskeyReauthenticationUseCase => {
  const run = async ({ userId, purpose }: Input) => {
    const now = Instant.now();
    return RA.flow(
      passkeyCredentialsResolverByUserId.resolve(userId),
      RA.andThen((credentials) => credentials.length > 0 ? RA.ok(credentials) : RA.err(PasskeyRequiredError.create())),
      RA.map((credentials) => ({ credentials })),
      RA.bind('options', ({ credentials }) =>
        generateAuthenticationOptions({
          rpID: rpId,
          userVerification: 'required',
          allowCredentials: credentials.map(({ credentialId, transports }) => ({
            id: credentialId,
            transports: [...transports],
          })),
        })),
      RA.bind(
        'issued',
        ({ options }) => WebAuthnChallenge.issue(now)({ challenge: options.challenge, purpose, userId }),
      ),
      RA.andThrough(({ issued }) => webAuthnChallengeIssuedStore.store(issued)),
      RA.map(({ options, issued }) => ({ options, challengeId: issued.aggregateState.challengeId })),
    );
  };

  return { run };
};

export const StartPasskeyReauthenticationUseCase = { create } as const;
