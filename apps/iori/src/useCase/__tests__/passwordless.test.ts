import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSqliteD1Fixture } from '../../adaptor/d1/__tests__/sqliteFixture.ts';
import { createD1PasswordRemovedStore } from '../../adaptor/d1/authentication/passwordRemovedStore.ts';
import { createD1ArchivableDomainEventsResolver } from '../../adaptor/d1/domainEvent/archivableDomainEventsResolver.ts';
import { AccountAuthentication } from '../../domain/authentication/accountAuthentication.ts';
import { DomainEventArchive } from '../../domain/domainEvent/domainEventArchive.ts';
import { Instant } from '../../domain/instant/instant.ts';
import { PasskeyCredentialId } from '../../domain/passkey/passkeyCredentialId.ts';
import type { Argon2idDerive } from '../../domain/password/argon2idDerive.ts';
import { UserPassword } from '../../domain/password/userPassword.ts';
import { RecoveryCode } from '../../domain/recoveryCode/recoveryCode.ts';
import type { SessionId } from '../../domain/session/sessionId.ts';
import type { UserId } from '../../domain/user/userId.ts';
import {
  createPasswordlessHarness,
  fakeDerive,
  HARNESS_ORIGIN,
  HARNESS_PASSWORD,
} from '../../testing/passwordlessHarness.ts';
import { createSoftwareAuthenticator, type SoftwareAuthenticator } from '../../testing/softwareAuthenticator.ts';
import { issueRecoveryCodes } from '../helper/issueRecoveryCodes.ts';
import type { RegistrationProof } from '../startPasskeyRegistration.ts';

const setup = (derive?: Argon2idDerive) => {
  const fixture = createSqliteD1Fixture();
  const h = createPasswordlessHarness(fixture.db, derive);
  const rows = (table: string) => fixture.sqlite.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
  return { ...fixture, ...h, rows };
};

const later = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));
const MINUTE = 60 * 1000;
const SESSION_LIFETIME = 7 * 24 * 60 * MINUTE;

afterEach(() => {
  vi.useRealTimers();
});

describe('パスワードの削除', () => {
  it('パスワードを消し、復旧コードを10個返し、DB にはハッシュだけを保存する', async () => {
    const h = setup();

    const user = await h.createPasswordlessUser();

    expect(await h.hasPassword(user.userId)).toBe(false);
    expect(new Set(user.recoveryCodes).size).toBe(10);
    for (const code of user.recoveryCodes) expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(h.rows('recovery_codes')).toHaveLength(10);
    const everything = JSON.stringify([h.rows('recovery_codes'), h.rows('domain_events')]);
    for (const code of user.recoveryCodes) {
      expect(everything).not.toContain(code);
      expect(everything).not.toContain(code.replaceAll('-', ''));
    }
    const events = h.rows('domain_events').filter(({ eventName }) =>
      eventName === 'userPassword.removed' || eventName === 'recoveryCode.issued'
    );
    expect(events).toHaveLength(2);
    for (const { codeHash } of h.rows('recovery_codes')) {
      expect(JSON.stringify(events)).not.toContain(codeHash as string);
    }
  });

  it('操作したセッションを残し、同じ利用者のほかのセッションだけを消す', async () => {
    const h = setup();
    const user = await h.createUser();
    const other = await h.createUser();
    const passkey = await h.addPasskey(user.userId);
    const current = await h.startSession(user.userId);
    await h.startSession(user.userId);
    const otherSession = await h.startSession(other.userId);

    await h.removePassword.run({
      userId: user.userId,
      sessionId: current,
      assertion: await h.prove(passkey.authenticator, user.userId, 'removePassword'),
    });

    expect(h.rows('sessions').map(({ sessionId }) => sessionId).sort()).toEqual([current, otherSession].sort());
  });

  it('パスキーが無い利用者は本人確認を始められない', async () => {
    const h = setup();
    const user = await h.createUser();

    const started = await h.startReauthentication.run({ userId: user.userId, purpose: 'removePassword' });

    expect(started).toMatchObject({ ok: false, err: { type: 'PasskeyRequiredError' } });
  });

  it('別の操作のチャレンジでは削除できない', async () => {
    const h = setup();
    const user = await h.createUser();
    const passkey = await h.addPasskey(user.userId);

    const result = await h.removePassword.run({
      userId: user.userId,
      sessionId: await h.startSession(user.userId),
      assertion: await h.prove(passkey.authenticator, user.userId, 'linkBlueskyAccount'),
    });

    expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
    expect(await h.hasPassword(user.userId)).toBe(true);
  });

  it('一度使ったチャレンジは使い回せない', async () => {
    const h = setup();
    const user = await h.createUser();
    const passkey = await h.addPasskey(user.userId);
    const assertion = await h.prove(passkey.authenticator, user.userId, 'linkBlueskyAccount');
    const proof = { kind: 'passkey' as const, assertion };

    const first = await h.verifyIdentity.run({ userId: user.userId, purpose: 'linkBlueskyAccount', proof });
    const second = await h.verifyIdentity.run({ userId: user.userId, purpose: 'linkBlueskyAccount', proof });

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
  });

  it('5分を過ぎたチャレンジでは削除できない', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const h = setup();
    const user = await h.createUser();
    const passkey = await h.addPasskey(user.userId);
    const assertion = await h.prove(passkey.authenticator, user.userId, 'removePassword');
    later(5 * MINUTE);

    const result = await h.removePassword.run({
      userId: user.userId,
      sessionId: await h.startSession(user.userId),
      assertion,
    });

    expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
    expect(await h.hasPassword(user.userId)).toBe(true);
  });

  it('別の利用者のパスキーでは本人確認できない', async () => {
    const h = setup();
    const victim = await h.createUser();
    const attacker = await h.createUser();
    await h.addPasskey(victim.userId);
    const attackerPasskey = await h.addPasskey(attacker.userId);
    const started = await h.startReauthentication.run({ userId: victim.userId, purpose: 'removePassword' });
    if (!started.ok) throw new Error('unexpected');

    const result = await h.removePassword.run({
      userId: victim.userId,
      sessionId: await h.startSession(victim.userId),
      assertion: await h.assertionBy(attackerPasskey.authenticator, victim.userId, started.val),
    });

    expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
    expect(await h.hasPassword(victim.userId)).toBe(true);
  });

  it('認証に使ったパスキーが保存の時点で無ければ、何も変えない', async () => {
    const h = setup();
    const user = await h.createUser();
    await h.addPasskey(user.userId);
    const current = await h.startSession(user.userId);
    await h.startSession(user.userId);
    const now = Instant.now();
    const issued = await issueRecoveryCodes(now, user.userId);

    const result = await createD1PasswordRemovedStore(h.db).store({
      removed: UserPassword.removed(now)(user.userId),
      issued: issued.event,
      recoveryCodes: issued.stored,
      provenBy: PasskeyCredentialId.orThrow('deleted-meanwhile'),
      keptSessionId: current,
    });

    expect(result).toMatchObject({ ok: false, err: { type: 'PasskeyRequiredError' } });
    expect(await h.hasPassword(user.userId)).toBe(true);
    expect(h.rows('recovery_codes')).toEqual([]);
    expect(h.rows('sessions')).toHaveLength(2);
    expect(h.rows('domain_events').map(({ eventName }) => eventName)).not.toContain('userPassword.removed');
  });
});

describe('パスワードでのログイン', () => {
  it('利用者が無い、パスワードが無い、誤りのどれも、同じ設定の導出を1回して同じエラーにする', async () => {
    const derived: unknown[] = [];
    const h = setup(async (params) => {
      const { password: _password, salt: _salt, ...config } = params;
      derived.push(config);
      return fakeDerive(params);
    });
    const passwordless = await h.createPasswordlessUser();
    const withPassword = await h.createUser();
    const ctx = {} as never;
    const attempts = [
      { username: 'nobody' as never, password: HARNESS_PASSWORD },
      { username: passwordless.username, password: HARNESS_PASSWORD },
      { username: withPassword.username, password: 'wrongpassword12345' as never },
    ];

    const outcomes = [];
    for (const attempt of attempts) {
      derived.length = 0;
      const result = await h.signIn.run({ ...attempt, ctx });
      outcomes.push({ type: result.ok ? 'ok' : result.err.type, derived: [...derived] });
    }

    expect(outcomes[0]).toMatchObject({ type: 'UsernameOrPasswordInvalid' });
    expect(outcomes[0]!.derived).toHaveLength(1);
    expect(outcomes[1]).toEqual(outcomes[0]);
    expect(outcomes[2]).toEqual(outcomes[0]);
  });
});

describe('復旧コードでのログイン', () => {
  it('小文字や区切りの無い入力でもログインでき、残りが減り、最後の使用日時が残る', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();

    const result = await h.signInWithRecoveryCode.run({
      username: user.username,
      code: user.recoveryCodes[0]!.toLowerCase().replaceAll('-', ' '),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const methods = await h.getSignInMethods.run({ userId: user.userId, sessionId: result.val.sessionId });
    expect(methods.ok && methods.val).toMatchObject({
      registrationProof: 'recovery',
      recoveryCodes: { remaining: 9, lastUsedAt: expect.any(Number) },
    });
  });

  it('使用済み、誤り、存在しない利用者は同じエラーにし、セッションを作らない', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const code = user.recoveryCodes[0]!;
    await h.signInWithRecoveryCode.run({ username: user.username, code });
    const sessions = h.rows('sessions').length;

    const results = [
      await h.signInWithRecoveryCode.run({ username: user.username, code }),
      await h.signInWithRecoveryCode.run({ username: user.username, code: '0000-0000-0000-0000' }),
      await h.signInWithRecoveryCode.run({ username: 'nobody', code }),
      await h.signInWithRecoveryCode.run({ username: '', code: '' }),
    ];

    for (const result of results) expect(result).toEqual(results[0]);
    expect(results[0]).toMatchObject({ ok: false, err: { type: 'RecoverySignInRejectedError' } });
    expect(h.rows('sessions')).toHaveLength(sessions);
  });

  it('別の利用者の復旧コードではログインできない', async () => {
    const h = setup();
    const owner = await h.createPasswordlessUser();
    const other = await h.createPasswordlessUser();

    const result = await h.signInWithRecoveryCode.run({ username: other.username, code: owner.recoveryCodes[0]! });

    expect(result.ok).toBe(false);
  });

  it('他人が何度失敗しても本人の正しいコードは受け付け、超えたことは1回だけ記録する', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await h.signInWithRecoveryCode.run({ username: user.username, code: '0000-0000-0000-0000' });
    }

    const result = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });

    expect(result.ok).toBe(true);
    expect(h.exceeded).toEqual([user.userId]);
  });
});

const ACCESS_TABLES = ['oauth_access_tokens', 'oauth_authorization_codes', 'push_subscriptions'] as const;

const grantAccess = (h: ReturnType<typeof setup>, userIds: ReadonlyArray<UserId>) => {
  h.sqlite.prepare(
    'INSERT INTO oauth_applications(id,clientId,clientSecretHash,name,redirectUris,scopes,createdAt) VALUES (\'app\',\'client\',\'hash\',\'app\',\'[]\',\'[]\',1)',
  ).run();
  for (const userId of userIds) {
    h.sqlite.prepare(
      'INSERT INTO oauth_access_tokens(id,tokenHash,applicationId,userId,scopes,createdAt) VALUES (?,?,\'app\',?,\'[]\',1)',
    ).run(`token-${userId}`, `token-${userId}`, userId);
    h.sqlite.prepare(
      'INSERT INTO oauth_authorization_codes(codeHash,applicationId,userId,redirectUri,scopes,expiresAt,createdAt) VALUES (?,\'app\',?,\'x\',\'[]\',1,1)',
    ).run(`code-${userId}`, userId);
    h.sqlite.prepare(
      'INSERT INTO push_subscriptions(subscriptionId,userId,endpoint,p256dhKey,authKey,createdAt) VALUES (?,?,?,\'k\',\'k\',1)',
    ).run(`push-${userId}`, userId, `https://push.example/${userId}`);
  }
};

const reissueBy = async (
  h: ReturnType<typeof setup>,
  user: Awaited<ReturnType<ReturnType<typeof setup>['createPasswordlessUser']>>,
) => {
  const reissued = await h.reissueRecoveryCodes.run({
    userId: user.userId,
    sessionId: user.sessionId,
    assertion: await h.prove(user.authenticator, user.userId, 'reissueRecoveryCodes'),
  });
  if (!reissued.ok) throw new Error(reissued.err.type);
  return reissued.val;
};

describe('復旧コードの再発行', () => {
  it('古いコードをすべて無効にする', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();

    const reissued = await h.reissueRecoveryCodes.run({
      userId: user.userId,
      sessionId: user.sessionId,
      assertion: await h.prove(user.authenticator, user.userId, 'reissueRecoveryCodes'),
    });
    if (!reissued.ok) throw new Error(reissued.err.type);

    const old = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
    const fresh = await h.signInWithRecoveryCode.run({ username: user.username, code: reissued.val.recoveryCodes[0]! });
    expect(old.ok).toBe(false);
    expect(fresh.ok).toBe(true);
    expect(h.rows('recovery_codes')).toHaveLength(10);
  });

  it('パスワードがある利用者には発行しない', async () => {
    const h = setup();
    const user = await h.createUser();
    const passkey = await h.addPasskey(user.userId);

    const current = await h.startSession(user.userId);
    await h.startSession(user.userId);

    const result = await h.reissueRecoveryCodes.run({
      userId: user.userId,
      sessionId: current,
      assertion: await h.prove(passkey.authenticator, user.userId, 'reissueRecoveryCodes'),
    });

    expect(result).toMatchObject({ ok: false, err: { type: 'PasswordAlreadySetError' } });
    expect(h.rows('recovery_codes')).toEqual([]);
    expect(h.rows('sessions')).toHaveLength(2);
  });

  it('盗まれたコードで入ったセッション、登録の許可、登録のチャレンジを消し、操作したセッションを残す', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const other = await h.createPasswordlessUser();
    const stolen = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
    if (!stolen.ok) throw new Error('unexpected');
    const request = {
      userId: user.userId,
      sessionId: stolen.val.sessionId,
      proof: { kind: 'recovery' as const },
    };
    const started = await h.startRegistration.run(request);
    if (!started.ok) throw new Error('unexpected');

    await reissueBy(h, user);

    expect(h.rows('sessions').map(({ sessionId }) => sessionId).sort()).toEqual(
      [user.sessionId, other.sessionId].sort(),
    );
    expect(h.rows('recovery_registration_grants')).toEqual([]);
    expect(h.rows('webauthn_challenges')).toEqual([]);
    expect((await h.startRegistration.run(request)).ok).toBe(false);
  });

  it('アクセストークン、認可コード、プッシュ通知の購読を消し、ほかの利用者のものは残す', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const other = await h.createPasswordlessUser();
    grantAccess(h, [user.userId, other.userId]);

    await reissueBy(h, user);

    for (const table of ACCESS_TABLES) {
      expect(h.rows(table).map(({ userId }) => userId)).toEqual([other.userId]);
    }
  });
});

describe('パスワードの再設定', () => {
  it('パスキーで確認して設定し、復旧コードをすべて無効にする', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const password = 'brand-new-password-value' as never;

    const restored = await h.restorePassword.run({
      userId: user.userId,
      password,
      assertion: await h.prove(user.authenticator, user.userId, 'restorePassword'),
    });

    expect(restored.ok).toBe(true);
    expect((await h.signIn.run({ username: user.username, password, ctx: {} as never })).ok).toBe(true);
    expect(h.rows('recovery_codes')).toEqual([]);
    const code = user.recoveryCodes[0]!;
    expect((await h.signInWithRecoveryCode.run({ username: user.username, code })).ok).toBe(false);
    const event = h.rows('domain_events').find(({ eventName }) => eventName === 'userPassword.restored');
    expect(event).toMatchObject({ aggregateState: null, eventPayload: JSON.stringify({ userId: user.userId }) });
  });

  it('再設定の前に発行した登録のチャレンジは使えなくし、ほかの利用者のものは残す', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const other = await h.createUser();
    const signedIn = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
    if (!signedIn.ok) throw new Error('unexpected');
    await h.startRegistration.run({
      userId: user.userId,
      sessionId: signedIn.val.sessionId,
      proof: { kind: 'recovery' },
    });
    await h.startRegistration.run({
      userId: other.userId,
      sessionId: await h.startSession(other.userId),
      proof: { kind: 'password', password: HARNESS_PASSWORD },
    });

    const restored = await h.restorePassword.run({
      userId: user.userId,
      password: 'brand-new-password-value' as never,
      assertion: await h.prove(user.authenticator, user.userId, 'restorePassword'),
    });

    expect(restored.ok).toBe(true);
    expect(h.rows('webauthn_challenges').map(({ userId }) => userId)).toEqual([other.userId]);
  });

  it('パスワードがある利用者のパスワードは置き換えない', async () => {
    const h = setup();
    const user = await h.createUser();
    const passkey = await h.addPasskey(user.userId);
    const before = h.rows('user_passwords');

    const result = await h.restorePassword.run({
      userId: user.userId,
      password: 'brand-new-password-value' as never,
      assertion: await h.prove(passkey.authenticator, user.userId, 'restorePassword'),
    });

    expect(result).toMatchObject({ ok: false, err: { type: 'PasswordAlreadySetError' } });
    expect(h.rows('user_passwords')).toEqual(before);
  });
});

describe('パスワードが無い利用者の本人確認', () => {
  it('パスワードは受け付けず、パスキーで次のパスキーを追加できる', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();

    const byPassword = await h.registerPasskey(user.userId);
    const byPasskey = await h.registerPasskey(user.userId, {
      kind: 'passkey',
      assertion: await h.prove(user.authenticator, user.userId, 'addPasskey'),
    });

    expect(byPassword).toMatchObject({ ok: false, err: { type: 'InvalidPassword' } });
    expect(byPasskey.ok).toBe(true);
  });
});

describe('復旧コードでログインしたセッション', () => {
  const recover = async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const signedIn = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
    if (!signedIn.ok) throw new Error('unexpected');
    return { h, user, sessionId: signedIn.val.sessionId };
  };

  it('先に発行した別の登録チャレンジは、1つ目の登録の後には使えない', async () => {
    const { h, user, sessionId } = await recover();
    const request = { userId: user.userId, sessionId, proof: { kind: 'recovery' as const } };
    const first = await h.startRegistration.run(request);
    const second = await h.startRegistration.run(request);
    if (!first.ok || !second.ok) throw new Error('unexpected');
    const complete = async ({ challengeId, options }: typeof first.val) => {
      const authenticator = await createSoftwareAuthenticator();
      return h.finishRegistration.run({
        userId: user.userId,
        sessionId,
        challengeId,
        response: await authenticator.createRegistrationResponse({
          challenge: options.challenge,
          origin: HARNESS_ORIGIN,
          rpId: new URL(HARNESS_ORIGIN).hostname,
        }),
      });
    };

    expect((await complete(first.val)).ok).toBe(true);
    expect(await complete(second.val)).toMatchObject({ ok: false, err: { type: 'WebAuthnChallengeInvalidError' } });
  });

  it('追加の本人確認なしでパスキーを1つ登録でき、2つ目には本人確認が要る', async () => {
    const { h, user, sessionId } = await recover();

    const first = await h.registerPasskey(user.userId, { kind: 'recovery' }, sessionId);
    const second = await h.registerPasskey(user.userId, { kind: 'recovery' }, sessionId);

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
  });

  it('最後の1個のコードを使い、10分を過ぎても、セッションの期限まで登録できる', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { h, user, sessionId } = await recover();
    h.sqlite.prepare('DELETE FROM recovery_codes WHERE usedAt IS NULL').run();
    later(SESSION_LIFETIME - MINUTE);
    const methods = await h.getSignInMethods.run({ userId: user.userId, sessionId });

    const result = await h.registerPasskey(user.userId, { kind: 'recovery' }, sessionId);

    expect(methods.ok && methods.val).toMatchObject({
      registrationProof: 'recovery',
      recoverySignIn: 'unavailable',
      recoveryCodes: { remaining: 0 },
    });
    expect(result.ok).toBe(true);
  });

  it('セッションの期限を過ぎると登録できない', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { h, user, sessionId } = await recover();
    later(SESSION_LIFETIME);

    const result = await h.registerPasskey(user.userId, { kind: 'recovery' }, sessionId);

    expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
  });

  it('セッションの行が無ければ、許可の行が残っていても使えない', async () => {
    const { h, user, sessionId } = await recover();
    h.sqlite.prepare('DELETE FROM sessions WHERE sessionId = ?').run(sessionId);

    const result = await h.registerPasskey(user.userId, { kind: 'recovery' }, sessionId);

    expect(h.rows('recovery_registration_grants')).toHaveLength(1);
    expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
  });

  it('ログアウトすると許可も消える', async () => {
    const { h, sessionId } = await recover();

    await h.signOut.run({ sessionId });

    expect(h.rows('recovery_registration_grants')).toEqual([]);
  });

  it('許可で始めた登録のチャレンジを、ほかの操作の本人確認に使えない', async () => {
    const { h, user, sessionId } = await recover();
    const attempt = async () => {
      const started = await h.startRegistration.run({ userId: user.userId, sessionId, proof: { kind: 'recovery' } });
      if (!started.ok) throw new Error('unexpected');
      return h.assertionBy(user.authenticator, user.userId, started.val);
    };
    const { userId } = user;

    const results = [
      await h.reissueRecoveryCodes.run({ userId, sessionId, assertion: await attempt() }),
      await h.restorePassword.run({
        userId,
        password: 'brand-new-password-value' as never,
        assertion: await attempt(),
      }),
      await h.removePassword.run({ userId, sessionId, assertion: await attempt() }),
      await h.verifyIdentity.run({
        userId,
        purpose: 'linkBlueskyAccount',
        proof: { kind: 'passkey', assertion: await attempt() },
      }),
    ];
    const deleted = await h.deletePasskey.run({ userId, credentialId: user.credentialId });

    for (const result of results) {
      expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
    }
    expect(deleted).toMatchObject({ ok: false, err: { type: 'LastPasskeyError' } });
    expect(await h.hasPassword(userId)).toBe(false);
    expect(h.rows('recovery_codes')).toHaveLength(10);
  });

  it('同じ利用者のほかのセッションには許さない', async () => {
    const { h, user } = await recover();

    const result = await h.registerPasskey(user.userId, { kind: 'recovery' }, user.sessionId);

    expect(result).toMatchObject({ ok: false, err: { type: 'InvalidPasskeyProofError' } });
  });
});

describe('パスキーの削除', () => {
  it('パスワードが無い利用者の最後の1つは削除できない', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();

    const result = await h.deletePasskey.run({ userId: user.userId, credentialId: user.credentialId });

    expect(result).toMatchObject({ ok: false, err: { type: 'LastPasskeyError' } });
    expect(await h.countPasskeys(user.userId)).toBe(1);
    expect(h.rows('domain_events').map(({ eventName }) => eventName)).not.toContain('passkeyCredential.deleted');
  });

  it('2つ目があれば削除でき、パスワードがあれば最後の1つも削除できる', async () => {
    const h = setup();
    const passwordless = await h.createPasswordlessUser();
    await h.addPasskey(passwordless.userId, {
      kind: 'passkey',
      assertion: await h.prove(passwordless.authenticator, passwordless.userId, 'addPasskey'),
    });
    const withPassword = await h.createUser();
    const only = await h.addPasskey(withPassword.userId);

    const one = await h.deletePasskey.run({
      userId: passwordless.userId,
      credentialId: passwordless.credentialId,
    });
    const last = await h.deletePasskey.run({ userId: withPassword.userId, credentialId: only.credentialId });

    expect(one.ok).toBe(true);
    expect(last.ok).toBe(true);
  });
});

describe('画面に出す状態', () => {
  it('登録の許可が無く、未使用のコードがある間だけ、復旧コードでのログインを案内する', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const recoverySignIn = async (sessionId: SessionId) => {
      const methods = await h.getSignInMethods.run({ userId: user.userId, sessionId });
      return methods.ok ? methods.val.recoverySignIn : undefined;
    };
    const signedIn = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
    if (!signedIn.ok) throw new Error('unexpected');

    const withoutGrant = await recoverySignIn(user.sessionId);
    const withGrant = await recoverySignIn(signedIn.val.sessionId);
    h.sqlite.prepare('DELETE FROM recovery_codes').run();
    const withoutCodes = await recoverySignIn(user.sessionId);

    expect([withoutGrant, withGrant, withoutCodes]).toEqual(['available', 'unavailable', 'unavailable']);
  });

  it('ログインする手段が無いアカウントは、パスワードの削除もパスキーの削除の制限も対象にしない', () => {
    const view = AccountAuthentication.describe(
      AccountAuthentication.of({ userId: 'bot' as never, password: undefined, passkeyCount: 0 as never }),
      undefined,
      0 as never,
    );

    expect(view).toMatchObject({ passwordRemoval: 'unavailable', passkeyDeletion: 'allowed' });
  });

  it('復旧コードの入力の読み間違いを正規化する', () => {
    const parsed = RecoveryCode.parse('oil0-abcd-efgh-jkmn');

    expect(parsed).toMatchObject({ ok: true, val: '0110ABCDEFGHJKMN' });
  });
});

describe('削除と一緒に失効するもの', () => {
  it('利用者のアクセストークン、認可コード、プッシュ通知の購読を消し、ほかの利用者のものは残す', async () => {
    const h = setup();
    const user = await h.createUser();
    const other = await h.createUser();
    grantAccess(h, [user.userId, other.userId]);
    const passkey = await h.addPasskey(user.userId);

    await h.removePassword.run({
      userId: user.userId,
      sessionId: await h.startSession(user.userId),
      assertion: await h.prove(passkey.authenticator, user.userId, 'removePassword'),
    });

    for (const table of ACCESS_TABLES) {
      expect(h.rows(table).map(({ userId }) => userId)).toEqual([other.userId]);
    }
  });
});

describe('パスワードでのログインと削除の競合', () => {
  it('検証の間にパスワードが削除されたら、セッションを作らない', async () => {
    let interrupt = () => {};
    const h = setup(async (params) => {
      const tag = await fakeDerive(params);
      interrupt();
      return tag;
    });
    const user = await h.createUser();
    interrupt = () => h.sqlite.prepare('DELETE FROM user_passwords WHERE userId = ?').run(user.userId);

    const result = await h.signIn.run({ username: user.username, password: HARNESS_PASSWORD, ctx: {} as never });

    expect(result).toMatchObject({ ok: false, err: { type: 'UsernameOrPasswordInvalid' } });
    expect(h.rows('sessions')).toEqual([]);
  });
});

describe('復旧コードの保存の確認', () => {
  const confirmationOf = async (h: ReturnType<typeof setup>, userId: UserId, sessionId: SessionId) => {
    const methods = await h.getSignInMethods.run({ userId, sessionId });
    return methods.ok ? methods.val.recoveryCodes.confirmation : undefined;
  };

  it('確認するまで未確認で、再発行すると再び未確認になる', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const h = setup();
    const user = await h.createPasswordlessUser();
    const before = await confirmationOf(h, user.userId, user.sessionId);

    await h.confirmRecoveryCodes.run({ userId: user.userId, issuedAt: user.issuedAt });
    const confirmed = await confirmationOf(h, user.userId, user.sessionId);
    later(MINUTE);
    await h.reissueRecoveryCodes.run({
      userId: user.userId,
      sessionId: user.sessionId,
      assertion: await h.prove(user.authenticator, user.userId, 'reissueRecoveryCodes'),
    });
    const stale = await h.confirmRecoveryCodes.run({ userId: user.userId, issuedAt: user.issuedAt });

    expect([before, confirmed]).toEqual(['unconfirmed', 'confirmed']);
    expect(stale).toMatchObject({ ok: false, err: { type: 'RecoveryCodesReplacedError' } });
    expect(await confirmationOf(h, user.userId, user.sessionId)).toBe('unconfirmed');
  });
});

describe('パスキーの登録と失効の競合', () => {
  const registrationInFlight = async (
    h: ReturnType<typeof setup>,
    userId: UserId,
    sessionId: SessionId,
    proof: RegistrationProof,
  ) => {
    const authenticator = await createSoftwareAuthenticator();
    const started = await h.startRegistration.run({ userId, sessionId, proof });
    if (!started.ok) throw new Error(started.err.type);
    const response = await authenticator.createRegistrationResponse({
      challenge: started.val.options.challenge,
      origin: HARNESS_ORIGIN,
      rpId: new URL(HARNESS_ORIGIN).hostname,
    });
    return (interrupt: () => Promise<unknown>) =>
      h.finishRegistrationInterruptedBy(interrupt).run({
        userId,
        sessionId,
        challengeId: started.val.challengeId,
        response,
      });
  };
  const registeredCount = (h: ReturnType<typeof setup>) =>
    h.rows('domain_events').filter(({ eventName }) => eventName === 'passkeyCredential.registered').length;

  it('検証の後にパスワードが削除されたら、ほかのセッションのパスキーを保存せず、イベントも残さない', async () => {
    const h = setup();
    const user = await h.createUser();
    const passkey = await h.addPasskey(user.userId);
    const current = await h.startSession(user.userId);
    const finish = await registrationInFlight(h, user.userId, await h.startSession(user.userId), {
      kind: 'password',
      password: HARNESS_PASSWORD,
    });
    const assertion = await h.prove(passkey.authenticator, user.userId, 'removePassword');

    const result = await finish(() => h.removePassword.run({ userId: user.userId, sessionId: current, assertion }));

    expect(result).toMatchObject({ ok: false, err: { type: 'SessionExpiredError' } });
    expect(await h.hasPassword(user.userId)).toBe(false);
    expect(await h.countPasskeys(user.userId)).toBe(1);
    expect(registeredCount(h)).toBe(1);
  });

  it('検証の後に復旧コードが再発行されたら、盗まれたコードのセッションのパスキーを保存しない', async () => {
    const h = setup();
    const user = await h.createPasswordlessUser();
    const stolen = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
    if (!stolen.ok) throw new Error('unexpected');
    const finish = await registrationInFlight(h, user.userId, stolen.val.sessionId, { kind: 'recovery' });

    const result = await finish(() => reissueBy(h, user));

    expect(result).toMatchObject({ ok: false, err: { type: 'SessionExpiredError' } });
    expect(await h.countPasskeys(user.userId)).toBe(1);
    expect(registeredCount(h)).toBe(1);
  });
});

describe('ドメインイベントに残るパスワードのハッシュ', () => {
  const passwordHashes = (h: ReturnType<typeof setup>) =>
    h.rows('user_passwords').flatMap(({ nonceHex, tagHex }) => [nonceHex as string, tagHex as string]);
  const setEvents = (h: ReturnType<typeof setup>, userId: UserId) =>
    h.rows('domain_events').filter(({ eventName, aggregateId }) =>
      eventName === 'userPassword.set' && aggregateId === userId
    );
  const remove = async (
    h: ReturnType<typeof setup>,
    userId: UserId,
    { authenticator }: Readonly<{ authenticator: SoftwareAuthenticator }>,
  ) => {
    const removed = await h.removePassword.run({
      userId,
      sessionId: await h.startSession(userId),
      assertion: await h.prove(authenticator, userId, 'removePassword'),
    });
    if (!removed.ok) throw new Error(removed.err.type);
  };

  it('削除すると、本人のイベントからハッシュを消して行は残し、ほかの利用者のイベントは変えない', async () => {
    const h = setup();
    const user = await h.registerAccount();
    const other = await h.registerAccount();
    const passkey = await h.addPasskey(user.userId);
    const othersEvents = setEvents(h, other.userId);
    const [nonceHex, tagHex] = passwordHashes(h);

    await remove(h, user.userId, passkey);

    const owner = JSON.stringify({ userId: user.userId });
    expect(setEvents(h, user.userId)).toMatchObject([{ aggregateState: owner, eventPayload: owner }]);
    expect(setEvents(h, other.userId)).toEqual(othersEvents);
    const everything = JSON.stringify(h.rows('domain_events'));
    expect(everything).not.toContain(nonceHex);
    expect(everything).not.toContain(tagHex);
  });

  it('再設定した後の次の削除でも、ハッシュを残さない', async () => {
    const h = setup();
    const user = await h.registerAccount();
    const passkey = await h.addPasskey(user.userId);
    await remove(h, user.userId, passkey);
    await h.restorePassword.run({
      userId: user.userId,
      password: 'brand-new-password-value' as never,
      assertion: await h.prove(passkey.authenticator, user.userId, 'restorePassword'),
    });
    const hashes = passwordHashes(h);

    await remove(h, user.userId, passkey);

    expect(hashes).toHaveLength(2);
    const everything = JSON.stringify(h.rows('domain_events'));
    for (const hash of hashes) expect(everything).not.toContain(hash);
  });

  it('ハッシュを消したイベントも退避できる', async () => {
    const h = setup();
    const user = await h.registerAccount();
    await remove(h, user.userId, await h.addPasskey(user.userId));

    const events = await createD1ArchivableDomainEventsResolver(h.db).resolve({
      cutoff: Instant.addDuration(Instant.now(), MINUTE),
      limit: 100,
      byteBudget: 1024 * 1024,
    });
    const archived = await Promise.all(events.val!.map(DomainEventArchive.redact(async (id) => id)));

    expect(archived.filter(({ eventName }) => eventName === 'userPassword.set')).toMatchObject([
      { aggregateId: user.userId, aggregateState: null, eventPayload: null },
    ]);
  });
});
