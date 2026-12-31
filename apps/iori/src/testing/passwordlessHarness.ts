import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { eq } from 'drizzle-orm';

import { createD1AccountAuthenticationResolver } from '../adaptor/d1/authentication/accountAuthenticationResolver.ts';
import { createD1PasswordRemovedStore } from '../adaptor/d1/authentication/passwordRemovedStore.ts';
import { createD1PasswordRestoredStore } from '../adaptor/d1/authentication/passwordRestoredStore.ts';
import { createD1PasswordSessionStartedStore } from '../adaptor/d1/authentication/passwordSessionStartedStore.ts';
import { createD1RecoveryAttemptReserver } from '../adaptor/d1/authentication/recoveryAttemptReserver.ts';
import { createD1RecoveryCodesConfirmedStore } from '../adaptor/d1/authentication/recoveryCodesConfirmedStore.ts';
import { createD1RecoveryCodesReissuedStore } from '../adaptor/d1/authentication/recoveryCodesReissuedStore.ts';
import { createD1RecoveryCodeStatusResolver } from '../adaptor/d1/authentication/recoveryCodeStatusResolver.ts';
import { createD1RecoveryRegistrationGrantResolver } from '../adaptor/d1/authentication/recoveryRegistrationGrantResolver.ts';
import { createD1RecoverySignInStore } from '../adaptor/d1/authentication/recoverySignInStore.ts';
import type { IoriD1Db } from '../adaptor/d1/client.ts';
import { createD1PasskeyCredentialResolverByCredentialId } from '../adaptor/d1/passkey/passkeyCredentialResolverByCredentialId.ts';
import { createD1PasskeyCredentialsResolverByUserId } from '../adaptor/d1/passkey/passkeyCredentialsResolverByUserId.ts';
import { createD1PasskeyDeletedStore } from '../adaptor/d1/passkey/passkeyDeletedStore.ts';
import { createD1PasskeyRegisteredStore } from '../adaptor/d1/passkey/passkeyRegisteredStore.ts';
import { createD1WebAuthnChallengeConsumer } from '../adaptor/d1/passkey/webAuthnChallengeConsumer.ts';
import { createD1WebAuthnChallengeIssuedStore } from '../adaptor/d1/passkey/webAuthnChallengeIssuedStore.ts';
import { passkeyCredentialsTable, sessionsTable, userPasswordsTable, usersTable } from '../adaptor/d1/schema.ts';
import { createD1SessionEndedStore } from '../adaptor/d1/session/sessionEndedStore.ts';
import { createD1SessionResolver } from '../adaptor/d1/session/sessionResolver.ts';
import { createD1LocalAccountRegisteredStore } from '../adaptor/d1/user/localAccountRegisteredStore.ts';
import { createD1UserResolver } from '../adaptor/d1/user/userResolver.ts';
import { createD1UserResolverByUsername } from '../adaptor/d1/user/userResolverByUsername.ts';
import { createD1UserPasswordResolver } from '../adaptor/d1/userPassword/userPasswordResolver.ts';
import { Instant } from '../domain/instant/instant.ts';
import { PasskeyCredentialId } from '../domain/passkey/passkeyCredentialId.ts';
import type { ReauthenticationPurpose } from '../domain/passkey/webAuthnChallenge.ts';
import type { WebAuthnChallengeId } from '../domain/passkey/webAuthnChallengeId.ts';
import type { Argon2idDerive } from '../domain/password/argon2idDerive.ts';
import { Password } from '../domain/password/password.ts';
import { SessionId } from '../domain/session/sessionId.ts';
import { registerLocalAccount } from '../domain/user/registerLocalAccount.ts';
import { UserId } from '../domain/user/userId.ts';
import { Username } from '../domain/user/username.ts';
import { createD1VerifyPasskeyReauthentication } from '../runtime/passkeyReauthentication.ts';
import { ConfirmRecoveryCodesUseCase } from '../useCase/confirmRecoveryCodes.ts';
import { DeletePasskeyUseCase } from '../useCase/deletePasskey.ts';
import { FinishPasskeyRegistrationUseCase } from '../useCase/finishPasskeyRegistration.ts';
import { GetSignInMethodsUseCase } from '../useCase/getSignInMethods.ts';
import { ReissueRecoveryCodesUseCase } from '../useCase/reissueRecoveryCodes.ts';
import { RemovePasswordUseCase } from '../useCase/removePassword.ts';
import { RestorePasswordUseCase } from '../useCase/restorePassword.ts';
import { SignInUseCase } from '../useCase/signIn.ts';
import { SignInWithRecoveryCodeUseCase } from '../useCase/signInWithRecoveryCode.ts';
import { SignOutUseCase } from '../useCase/signOut.ts';
import { StartPasskeyReauthenticationUseCase } from '../useCase/startPasskeyReauthentication.ts';
import { type RegistrationProof, StartPasskeyRegistrationUseCase } from '../useCase/startPasskeyRegistration.ts';
import { VerifyCurrentPasswordUseCase } from '../useCase/verifyCurrentPassword.ts';
import { VerifyIdentityUseCase } from '../useCase/verifyIdentity.ts';
import { createSoftwareAuthenticator, type SoftwareAuthenticator } from './softwareAuthenticator.ts';

export const HARNESS_ORIGIN = 'https://iori.test';
export const HARNESS_PASSWORD = Password.orThrow('securepassword1234');
const rpId = 'iori.test';

export const fakeDerive: Argon2idDerive = async ({ password, salt, tagLength }) => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...password, ...salt])));
  return Uint8Array.from({ length: tagLength }, (_, index) => digest[index % digest.length]!);
};

/** 実際の D1 アダプタでユースケースを組み立てる。sqlite のフィクスチャと workerd の D1 の両方で使う */
export const createPasswordlessHarness = (db: IoriD1Db, derive: Argon2idDerive = fakeDerive) => {
  const exceeded: UserId[] = [];
  const passkeyCredentialResolverByCredentialId = createD1PasskeyCredentialResolverByCredentialId(db);
  const passkeyCredentialsResolverByUserId = createD1PasskeyCredentialsResolverByUserId(db);
  const webAuthnChallengeIssuedStore = createD1WebAuthnChallengeIssuedStore(db);
  const accountAuthenticationResolver = createD1AccountAuthenticationResolver(db);
  const recoveryRegistrationGrantResolver = createD1RecoveryRegistrationGrantResolver(db);
  const verifyPasskeyReauthentication = createD1VerifyPasskeyReauthentication(db, HARNESS_ORIGIN);
  const userPasswordResolver = createD1UserPasswordResolver(db);
  const verifyIdentity = VerifyIdentityUseCase.create({
    verifyCurrentPassword: VerifyCurrentPasswordUseCase.create({ userPasswordResolver, argon2idDerive: derive }),
    verifyPasskeyReauthentication,
  });

  const finishRegistrationDeps = {
    webAuthnChallengeConsumer: createD1WebAuthnChallengeConsumer(db),
    passkeyCredentialResolverByCredentialId,
    passkeyRegisteredStore: createD1PasskeyRegisteredStore(db),
    rpId,
    origin: HARNESS_ORIGIN,
  };

  const useCases = {
    verifyIdentity,
    startRegistration: StartPasskeyRegistrationUseCase.create({
      userResolver: createD1UserResolver(db),
      verifyIdentity,
      recoveryRegistrationGrantResolver,
      passkeyCredentialsResolverByUserId,
      webAuthnChallengeIssuedStore,
      rpId,
    }),
    finishRegistration: FinishPasskeyRegistrationUseCase.create(finishRegistrationDeps),
    startReauthentication: StartPasskeyReauthenticationUseCase.create({
      passkeyCredentialsResolverByUserId,
      webAuthnChallengeIssuedStore,
      rpId,
    }),
    removePassword: RemovePasswordUseCase.create({
      verifyPasskeyReauthentication,
      accountAuthenticationResolver,
      passwordRemovedStore: createD1PasswordRemovedStore(db),
    }),
    reissueRecoveryCodes: ReissueRecoveryCodesUseCase.create({
      verifyPasskeyReauthentication,
      accountAuthenticationResolver,
      recoveryCodesReissuedStore: createD1RecoveryCodesReissuedStore(db),
    }),
    restorePassword: RestorePasswordUseCase.create({
      verifyPasskeyReauthentication,
      accountAuthenticationResolver,
      passwordRestoredStore: createD1PasswordRestoredStore(db),
      argon2idDerive: derive,
    }),
    signIn: SignInUseCase.create({
      userResolverByUsername: createD1UserResolverByUsername(db),
      userPasswordResolver,
      sessionStartedStore: createD1PasswordSessionStartedStore(db),
      argon2idDerive: derive,
    }),
    signInWithRecoveryCode: SignInWithRecoveryCodeUseCase.create({
      userResolverByUsername: createD1UserResolverByUsername(db),
      recoveryAttemptReserver: createD1RecoveryAttemptReserver(db),
      recoverySignInStore: createD1RecoverySignInStore(db),
      onAttemptsExceeded: (userId) => exceeded.push(userId),
    }),
    getSignInMethods: GetSignInMethodsUseCase.create({
      accountAuthenticationResolver,
      recoveryCodeStatusResolver: createD1RecoveryCodeStatusResolver(db),
      recoveryRegistrationGrantResolver,
    }),
    confirmRecoveryCodes: ConfirmRecoveryCodesUseCase.create({
      recoveryCodesConfirmedStore: createD1RecoveryCodesConfirmedStore(db),
    }),
    signOut: SignOutUseCase.create({
      sessionResolver: createD1SessionResolver(db),
      sessionEndedStore: createD1SessionEndedStore(db),
    }),
    deletePasskey: DeletePasskeyUseCase.create({
      passkeyCredentialResolverByCredentialId,
      passkeyDeletedStore: createD1PasskeyDeletedStore(db),
      accountAuthenticationResolver,
    }),
  } as const;

  /** 応答を検証してから保存するまでの間に、別の操作を割り込ませる */
  const finishRegistrationInterruptedBy = (interrupt: () => Promise<unknown>) =>
    FinishPasskeyRegistrationUseCase.create({
      ...finishRegistrationDeps,
      passkeyRegisteredStore: {
        store: async (...registration) => {
          await interrupt();
          return finishRegistrationDeps.passkeyRegisteredStore.store(...registration);
        },
      },
    });

  /** 登録のイベントも残す、本番と同じ保存で作った利用者 */
  const registerAccount = async () => {
    const username = Username.orThrow(`user-${crypto.randomUUID().slice(0, 8)}`);
    const registered = registerLocalAccount(Instant.now())({
      username,
      role: 'member',
      hashedPassword: await Password.hashPassword(derive)(HARNESS_PASSWORD),
      ctx: {
        getActorUri: (name: string) => new URL(`${HARNESS_ORIGIN}/users/${name}`),
        getInboxUri: (name: string) => new URL(`${HARNESS_ORIGIN}/users/${name}/inbox`),
      } as never,
    });
    const stored = await createD1LocalAccountRegisteredStore(db).store(registered);
    if (!stored.ok) throw new Error(stored.err.type);
    return { userId: registered.userCreated.aggregateState.id, username };
  };

  const createUser = async () => {
    const userId = UserId.generate();
    const username = Username.orThrow(`user-${userId.slice(0, 8)}`);
    await db.insert(usersTable).values({ userId, username });
    await db.insert(userPasswordsTable).values({
      userId,
      ...await Password.hashPassword(derive)(HARNESS_PASSWORD),
    });
    return { userId, username };
  };

  const startSession = async (userId: UserId) => {
    const sessionId = SessionId.generate();
    await db.insert(sessionsTable).values({ sessionId, userId, expires: new Date(Date.now() + 60 * 60 * 1000) });
    return sessionId;
  };

  const registerPasskey = async (
    userId: UserId,
    proof: RegistrationProof = { kind: 'password', password: HARNESS_PASSWORD },
    givenSessionId?: SessionId,
  ) => {
    const sessionId = givenSessionId ?? await startSession(userId);
    const authenticator = await createSoftwareAuthenticator();
    const started = await useCases.startRegistration.run({ userId, sessionId, proof });
    if (!started.ok) return { ok: false as const, err: started.err };
    const registered = await useCases.finishRegistration.run({
      userId,
      sessionId,
      challengeId: started.val.challengeId,
      response: await authenticator.createRegistrationResponse({
        challenge: started.val.options.challenge,
        origin: HARNESS_ORIGIN,
        rpId,
      }),
    });
    if (!registered.ok) return { ok: false as const, err: registered.err };
    if (givenSessionId === undefined) await db.delete(sessionsTable).where(eq(sessionsTable.sessionId, sessionId));
    return { ok: true as const, authenticator, credentialId: PasskeyCredentialId.orThrow(authenticator.credentialId) };
  };

  const addPasskey = async (userId: UserId, proof?: RegistrationProof) => {
    const registered = await registerPasskey(userId, proof);
    if (!registered.ok) throw new Error(registered.err.type);
    return registered;
  };

  const assertionBy = async (
    authenticator: SoftwareAuthenticator,
    userId: UserId,
    started: Readonly<{ challengeId: WebAuthnChallengeId; options: Readonly<{ challenge: string }> }>,
  ) => ({
    challengeId: started.challengeId,
    response: await authenticator.createAuthenticationResponse({
      challenge: started.options.challenge,
      origin: HARNESS_ORIGIN,
      rpId,
      counter: 0,
      userHandle: isoBase64URL.fromUTF8String(userId),
    }),
  });

  const prove = async (authenticator: SoftwareAuthenticator, userId: UserId, purpose: ReauthenticationPurpose) => {
    const started = await useCases.startReauthentication.run({ userId, purpose });
    if (!started.ok) throw new Error(started.err.type);
    return assertionBy(authenticator, userId, started.val);
  };

  /** パスキーを1つ持ち、パスワードを削除した利用者 */
  const createPasswordlessUser = async () => {
    const user = await createUser();
    const passkey = await addPasskey(user.userId);
    const sessionId = await startSession(user.userId);
    const removed = await useCases.removePassword.run({
      userId: user.userId,
      sessionId,
      assertion: await prove(passkey.authenticator, user.userId, 'removePassword'),
    });
    if (!removed.ok) throw new Error(removed.err.type);
    return { ...user, ...passkey, sessionId, ...removed.val };
  };

  const countPasskeys = async (userId: UserId) =>
    (await db.select().from(passkeyCredentialsTable)).filter((row) => row.userId === userId).length;
  const hasPassword = async (userId: UserId) =>
    (await db.select().from(userPasswordsTable)).some((row) => row.userId === userId);

  return {
    ...useCases,
    exceeded,
    finishRegistrationInterruptedBy,
    registerAccount,
    createUser,
    createPasswordlessUser,
    startSession,
    registerPasskey,
    addPasskey,
    assertionBy,
    prove,
    countPasskeys,
    hasPassword,
  };
};
