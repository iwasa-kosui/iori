import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

import { createD1Db } from '../src/adaptor/d1/client.ts';
import { createPasswordlessHarness } from '../src/testing/passwordlessHarness.ts';

describe('パスワードが無い状態の原子性(実 D1)', () => {
  const h = createPasswordlessHarness(createD1Db(env.DB));

  it('パスワードの削除と最後のパスキーの削除が並行しても、ログインの手段が残る', async () => {
    for (let round = 0; round < 5; round += 1) {
      const user = await h.createUser();
      const passkey = await h.addPasskey(user.userId);
      const sessionId = await h.startSession(user.userId);
      const assertion = await h.prove(passkey.authenticator, user.userId, 'removePassword');

      await Promise.all([
        h.removePassword.run({ userId: user.userId, sessionId, assertion }),
        h.deletePasskey.run({ userId: user.userId, credentialId: passkey.credentialId }),
      ]);

      const hasPassword = await h.hasPassword(user.userId);
      expect(hasPassword || await h.countPasskeys(user.userId) > 0).toBe(true);
    }
  });

  it('パスワードが無い利用者の2つのパスキーを並行して削除しても、1つは残る', async () => {
    for (let round = 0; round < 5; round += 1) {
      const user = await h.createPasswordlessUser();
      const second = await h.addPasskey(user.userId, {
        kind: 'passkey',
        assertion: await h.prove(user.authenticator, user.userId, 'addPasskey'),
      });

      const results = await Promise.all(
        [user.credentialId, second.credentialId].map((credentialId) =>
          h.deletePasskey.run({ userId: user.userId, credentialId })
        ),
      );

      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(await h.countPasskeys(user.userId)).toBe(1);
    }
  });

  it('同じ復旧コードを並行して使っても、ログインできるのは1回だけ', async () => {
    const user = await h.createPasswordlessUser();
    const code = user.recoveryCodes[0]!;

    const results = await Promise.all(
      Array.from({ length: 4 }, () => h.signInWithRecoveryCode.run({ username: user.username, code })),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const sessions = await env.DB.prepare('SELECT COUNT(*) AS count FROM sessions WHERE userId = ?')
      .bind(user.userId).first<{ count: number }>();
    expect(sessions!.count).toBe(2);
  });

  it('並行した失敗も漏れなく数え、超えた後も本人の正しいコードは受け付ける', async () => {
    const user = await h.createPasswordlessUser();

    await Promise.all(
      Array.from(
        { length: 12 },
        () => h.signInWithRecoveryCode.run({ username: user.username, code: '0000-0000-0000-0000' }),
      ),
    );
    const state = await env.DB.prepare('SELECT attemptCount FROM recovery_code_states WHERE userId = ?')
      .bind(user.userId).first<{ attemptCount: number }>();
    const result = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });

    expect(state!.attemptCount).toBe(12);
    expect(h.exceeded).toContain(user.userId);
    expect(result.ok).toBe(true);
  });

  it('同じチャレンジを並行して使っても、通るのは1回だけ', async () => {
    const user = await h.createPasswordlessUser();
    const assertion = await h.prove(user.authenticator, user.userId, 'linkBlueskyAccount');

    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        h.verifyIdentity.run({
          userId: user.userId,
          purpose: 'linkBlueskyAccount',
          proof: { kind: 'passkey', assertion },
        })),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
  });

  it('再発行と、盗まれたコードのセッションによるパスキーの登録が並行しても、再発行の後には登録を保存しない', async () => {
    for (let round = 0; round < 5; round += 1) {
      const user = await h.createPasswordlessUser();
      const stolen = await h.signInWithRecoveryCode.run({ username: user.username, code: user.recoveryCodes[0]! });
      if (!stolen.ok) throw new Error('unexpected');
      const assertion = await h.prove(user.authenticator, user.userId, 'reissueRecoveryCodes');

      const [reissued, registered] = await Promise.all([
        h.reissueRecoveryCodes.run({ userId: user.userId, sessionId: user.sessionId, assertion }),
        h.registerPasskey(user.userId, { kind: 'recovery' }, stolen.val.sessionId),
      ]);

      const late = await h.registerPasskey(user.userId, { kind: 'recovery' }, stolen.val.sessionId);

      expect(reissued.ok).toBe(true);
      expect(late.ok).toBe(false);
      expect(await h.countPasskeys(user.userId)).toBe(registered.ok ? 2 : 1);
      const sessions = await env.DB.prepare('SELECT sessionId FROM sessions WHERE userId = ?').bind(user.userId).all();
      expect(sessions.results).toEqual([{ sessionId: user.sessionId }]);
    }
  });

  it('パスワードを削除すると、登録時のイベントからハッシュを消す', async () => {
    const user = await h.registerAccount();
    const passkey = await h.addPasskey(user.userId);

    const removed = await h.removePassword.run({
      userId: user.userId,
      sessionId: await h.startSession(user.userId),
      assertion: await h.prove(passkey.authenticator, user.userId, 'removePassword'),
    });

    const owner = JSON.stringify({ userId: user.userId });
    const event = await env.DB.prepare(
      'SELECT aggregateState, eventPayload FROM domain_events WHERE aggregateId = ? AND eventName = ?',
    ).bind(user.userId, 'userPassword.set').first();
    expect(removed.ok).toBe(true);
    expect(event).toEqual({ aggregateState: owner, eventPayload: owner });
  });
});
