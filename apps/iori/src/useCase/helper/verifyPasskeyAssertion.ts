import { RA } from '@iwasa-kosui/result';
import {
  type AuthenticationResponseJSON,
  type VerifiedAuthenticationResponse,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

import { type PasskeyCredential, PasskeyVerificationFailedError } from '../../domain/passkey/passkeyCredential.ts';
import type { WebAuthnChallenge } from '../../domain/passkey/webAuthnChallenge.ts';

export const verifyPasskeyAssertion = async (
  { response, challenge, credential, rpId, origin }: Readonly<{
    response: AuthenticationResponseJSON;
    challenge: WebAuthnChallenge;
    credential: PasskeyCredential;
    rpId: string;
    origin: string;
  }>,
): RA<VerifiedAuthenticationResponse['authenticationInfo'], PasskeyVerificationFailedError> => {
  try {
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: origin,
      expectedRPID: rpId,
      credential: {
        id: credential.credentialId,
        publicKey: isoBase64URL.toBuffer(credential.publicKey),
        counter: credential.counter,
        transports: [...credential.transports],
      },
      requireUserVerification: true,
    });
    return verification.verified
      ? RA.ok(verification.authenticationInfo)
      : RA.err(PasskeyVerificationFailedError.create('The authentication response was not verified.'));
  } catch (error) {
    return RA.err(PasskeyVerificationFailedError.create(error instanceof Error ? error.message : String(error)));
  }
};
