import type { IoriD1Db } from '../adaptor/d1/client.ts';
import { createD1PasskeyCredentialResolverByCredentialId } from '../adaptor/d1/passkey/passkeyCredentialResolverByCredentialId.ts';
import { createD1PasskeyUsedStore } from '../adaptor/d1/passkey/passkeyUsedStore.ts';
import { createD1WebAuthnChallengeConsumer } from '../adaptor/d1/passkey/webAuthnChallengeConsumer.ts';
import { VerifyPasskeyReauthenticationUseCase } from '../useCase/verifyPasskeyReauthentication.ts';

export const createD1VerifyPasskeyReauthentication = (
  db: IoriD1Db,
  origin: string,
): VerifyPasskeyReauthenticationUseCase =>
  VerifyPasskeyReauthenticationUseCase.create({
    webAuthnChallengeConsumer: createD1WebAuthnChallengeConsumer(db),
    passkeyCredentialResolverByCredentialId: createD1PasskeyCredentialResolverByCredentialId(db),
    passkeyUsedStore: createD1PasskeyUsedStore(db),
    rpId: new URL(origin).hostname,
    origin,
  });
