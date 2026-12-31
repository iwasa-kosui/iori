import { RA } from '@iwasa-kosui/result';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

import { InvalidPasskeyProofError, PasskeyProof } from '../domain/authentication/passkeyProof.ts';
import { Instant } from '../domain/instant/instant.ts';
import {
  PasskeyCredential,
  type PasskeyCredentialResolverByCredentialId,
  type PasskeyUsedStore,
} from '../domain/passkey/passkeyCredential.ts';
import { PasskeyCredentialId } from '../domain/passkey/passkeyCredentialId.ts';
import type { ReauthenticationPurpose, WebAuthnChallengeConsumer } from '../domain/passkey/webAuthnChallenge.ts';
import type { WebAuthnChallengeId } from '../domain/passkey/webAuthnChallengeId.ts';
import type { UserId } from '../domain/user/userId.ts';
import { consumeWebAuthnChallengeWith } from './helper/consumeWebAuthnChallenge.ts';
import { rejectCrossOriginClientData } from './helper/rejectCrossOriginClientData.ts';
import { verifyPasskeyAssertion } from './helper/verifyPasskeyAssertion.ts';

export type PasskeyAssertion = Readonly<{
  challengeId: WebAuthnChallengeId;
  response: AuthenticationResponseJSON;
}>;

export type VerifyPasskeyReauthenticationUseCase = Readonly<{
  run: <TPurpose extends ReauthenticationPurpose>(
    input: Readonly<{ userId: UserId; purpose: TPurpose; assertion: PasskeyAssertion }>,
  ) => RA<PasskeyProof<TPurpose>, InvalidPasskeyProofError>;
}>;

export type VerifyPasskeyReauthenticationDeps = Readonly<{
  webAuthnChallengeConsumer: WebAuthnChallengeConsumer;
  passkeyCredentialResolverByCredentialId: PasskeyCredentialResolverByCredentialId;
  passkeyUsedStore: PasskeyUsedStore;
  rpId: string;
  origin: string;
}>;

const create = ({
  webAuthnChallengeConsumer,
  passkeyCredentialResolverByCredentialId,
  passkeyUsedStore,
  rpId,
  origin,
}: VerifyPasskeyReauthenticationDeps): VerifyPasskeyReauthenticationUseCase => {
  const run: VerifyPasskeyReauthenticationUseCase['run'] = async ({ userId, purpose, assertion }) => {
    const now = Instant.now();
    const invalid = () => RA.err(InvalidPasskeyProofError.create());
    const challenge = await consumeWebAuthnChallengeWith(webAuthnChallengeConsumer, now)(assertion.challengeId, {
      purpose,
      userId,
    });
    if (!challenge.ok) return invalid();
    const credentialId = PasskeyCredentialId.parse(assertion.response.id);
    if (!credentialId.ok) return invalid();
    const resolved = await passkeyCredentialResolverByCredentialId.resolve(credentialId.val);
    if (!resolved.ok || resolved.val === undefined) return invalid();
    const credential = resolved.val;

    // allowCredentials を指定した認証では userHandle が省かれることがある
    const { userHandle, clientDataJSON } = assertion.response.response;
    if (userHandle !== undefined && isoBase64URL.toUTF8String(userHandle) !== userId) return invalid();
    const sameOrigin = await rejectCrossOriginClientData(clientDataJSON);
    if (!sameOrigin.ok) return invalid();
    const proof = PasskeyProof.fromVerified(credential, { userId, purpose });
    if (!proof.ok) return invalid();
    const info = await verifyPasskeyAssertion({
      response: assertion.response,
      challenge: challenge.val,
      credential,
      rpId,
      origin,
    });
    if (!info.ok) return invalid();
    await passkeyUsedStore.store(
      PasskeyCredential.use(now)(credential, {
        counter: info.val.newCounter,
        backedUp: info.val.credentialBackedUp,
      }),
    );
    return RA.ok(proof.val);
  };

  return { run };
};

export const VerifyPasskeyReauthenticationUseCase = { create } as const;
