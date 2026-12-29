import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { WranglerResult } from '../deploy.ts';
import { setup } from '../setup.ts';

const ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
const OBJECTS_PATH = /\/r2\/buckets\/([^/?]+)\/objects(?:\/([^?]+))?/;

const ok = (stdout = ''): WranglerResult => ({ status: 0, stdout, stderr: '' });
const failed = (stderr = ''): WranglerResult => ({ status: 1, stdout: '', stderr });

type Reply = { status: number; retryAfter?: string; body?: unknown };

// 削除の順番の制約は、実機の wrangler で確認したものに合わせる。
const createCloudflare = () => ({
  workers: new Set(['iori']),
  consumers: new Map([['iori-queue', 'iori']]),
  queues: new Set(['iori-queue', 'iori-dlq']),
  databases: ['iori-db'],
  namespaces: [{ title: 'iori-kv', id: 'kv-id' }],
  buckets: new Map([
    ['iori-uploads', new Set(['uploads/a/original.webp', 'uploads/b/thumb nail#1.webp', 'c', 'd', 'e'])],
    ['iori-event-archive', new Set<string>()],
  ]),
  failures: new Map<string, WranglerResult>(),
  replies: [] as { method: string; match: string; reply: Reply; times: number }[],
  multipartLeft: new Set<string>(),
  tokens: 0,
  references: {} as Record<string, unknown>,
  tails: [] as unknown[],
  r2Enabled: true,
});

describe('destroy', () => {
  let root: string;
  let cloudflare: ReturnType<typeof createCloudflare>;
  let commandLog: string[];
  let requests: { method: string; url: string; authorization: string }[];
  let output: string[];
  let questions: string[];
  let waits: number[];
  let inFlight: number;
  let maxInFlight: number;
  let unscoped: string[];
  let marks: unknown[];

  const settingsPath = () => join(root, 'setup.json');
  const writeSettings = (overrides: Record<string, unknown> = {}) =>
    writeFileSync(
      settingsPath(),
      JSON.stringify({
        accountId: ACCOUNT_ID,
        name: 'iori',
        origin: 'https://iori.alice.workers.dev',
        timeZone: 'Asia/Tokyo',
        aiBot: false,
        deployed: true,
        ...overrides,
      }),
    );

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'iori-destroy-test-'));
    cloudflare = createCloudflare();
    commandLog = [];
    requests = [];
    output = [];
    questions = [];
    waits = [];
    inFlight = 0;
    maxInFlight = 0;
    unscoped = [];
    marks = [];
    writeSettings();
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const isMutation = (command: string) => /^delete | delete | consumer remove /.test(command);
  const mutations = () => commandLog.filter(isMutation);
  const objectDeletes = () => requests.filter(({ method, url }) => method === 'DELETE' && url.includes('/objects/'));

  const accountConfigPath = () => join(root, 'wrangler.account.json');
  const savedSettings = () => JSON.parse(readFileSync(settingsPath(), 'utf8'));

  const wrangler = (given: readonly string[]): WranglerResult => {
    const at = given.indexOf(accountConfigPath());
    const args = at < 0 ? given : [...given.slice(0, at - 1), ...given.slice(at + 1)];
    const command = args.join(' ');
    if (at < 0) unscoped.push(command);
    commandLog.push(command);
    if (isMutation(command)) marks.push(savedSettings().destroying);
    for (const [prefix, result] of cloudflare.failures) {
      if (command.startsWith(prefix)) return result;
    }
    if (command === 'whoami --json') {
      return ok(JSON.stringify({ accounts: [{ id: ACCOUNT_ID, name: 'Alice' }] }));
    }
    if (command === 'auth token --json') {
      cloudflare.tokens += 1;
      return ok(JSON.stringify({ type: 'oauth', token: `hidden-token-${cloudflare.tokens}` }));
    }
    if (command.startsWith('deployments list')) {
      return cloudflare.workers.has(args[3]) ? ok('[]') : failed('does not exist [code: 10007]');
    }
    if (command === 'd1 list --json') return ok(JSON.stringify(cloudflare.databases.map((name) => ({ name }))));
    if (command === 'kv namespace list') return ok(JSON.stringify(cloudflare.namespaces));
    if (command.startsWith('queues info')) {
      return cloudflare.queues.has(args[2])
        ? ok(`Queue Name: ${args[2]}\n`)
        : failed(`Queue "${args[2]}" does not exist.`);
    }
    if (command.startsWith('queues consumer remove')) {
      if (cloudflare.consumers.get(args[3]) !== args[4]) {
        return failed(`No worker consumer '${args[4]}' exists for queue ${args[3]}`);
      }
      cloudflare.consumers.delete(args[3]);
      return ok();
    }
    if (command.startsWith('delete ')) {
      if ([...cloudflare.consumers.values()].includes(args[2])) return failed('consumer [code: 10064]');
      cloudflare.workers.delete(args[2]);
      return ok();
    }
    if (command.startsWith('queues delete')) {
      if (cloudflare.workers.has('iori')) return failed('queue is in use');
      cloudflare.queues.delete(args[2]);
      return ok();
    }
    if (command.startsWith('d1 delete')) {
      cloudflare.databases = cloudflare.databases.filter((name) => name !== args[2]);
      return ok();
    }
    if (command.startsWith('kv namespace delete')) {
      cloudflare.namespaces = cloudflare.namespaces.filter(({ id }) => id !== args[4]);
      return ok();
    }
    return failed(`unexpected command ${command}`);
  };

  const respond = ({ status, retryAfter, body }: Reply) => ({
    status,
    json: () => Promise.resolve(body),
    headers: { get: (name: string) => (name === 'retry-after' ? retryAfter ?? null : null) },
  });

  const fetchImpl = async (url: string, init: { method?: string; headers: Record<string, string> }) => {
    const method = init.method ?? 'GET';
    requests.push({ method, url, authorization: init.headers.Authorization });
    const injected = cloudflare.replies.find((entry) =>
      entry.method === method && url.includes(entry.match) && entry.times > 0
    );
    if (injected !== undefined) {
      injected.times -= 1;
      return respond(injected.reply);
    }
    if (url.endsWith('/references')) {
      return respond({ status: 200, body: { success: true, result: cloudflare.references } });
    }
    if (url.includes('/tails/by-consumer/')) {
      return respond({ status: 200, body: { success: true, result: cloudflare.tails } });
    }
    const objects = OBJECTS_PATH.exec(url);
    if (objects === null) {
      const bucket = url.split('/').at(-1) ?? '';
      if (!cloudflare.r2Enabled) return respond({ status: 403, body: { errors: [{ code: 10042 }] } });
      if (!cloudflare.buckets.has(bucket)) return respond({ status: 404, body: { success: false } });
      if (method === 'DELETE') {
        commandLog.push(`r2 bucket delete ${bucket}`);
        if (cloudflare.buckets.get(bucket)!.size > 0 || cloudflare.multipartLeft.has(bucket)) {
          const errors = [{ code: 10008, message: 'The bucket you tried to delete is not empty' }];
          return respond({ status: 409, body: { success: false, errors } });
        }
        cloudflare.buckets.delete(bucket);
      }
      return respond({ status: 200, body: { success: true } });
    }
    const keys = cloudflare.buckets.get(objects[1])!;
    if (method === 'DELETE') {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      keys.delete(objects[2].split('/').map(decodeURIComponent).join('/'));
      return respond({ status: 200, body: { success: true } });
    }
    // 1ページを2件にして、複数ページの削除を再現する。
    const page = [...keys].slice(0, 2).map((key) => ({ key }));
    return respond({
      status: 200,
      body: { success: true, result: page, result_info: { is_truncated: String(keys.size > 2) } },
    });
  };

  const destroy = (
    argv: string[] = [],
    { answer = 'iori', env = {} }: { answer?: string | null; env?: Record<string, string> } = {},
  ) =>
    setup({
      argv: ['--destroy', ...argv],
      env: { LANG: 'ja_JP.UTF-8', ...env },
      run: wrangler,
      fetchImpl,
      settingsPath: settingsPath(),
      accountConfigPath: accountConfigPath(),
      ask: (question) => {
        questions.push(question);
        return Promise.resolve(answer ?? undefined);
      },
      sleep: (milliseconds) => {
        waits.push(milliseconds);
        return Promise.resolve();
      },
      log: (message) => output.push(message),
    });
  const failureOf = (promise: Promise<void>) => promise.then(() => '', (error: Error) => error.message);
  const inject = (method: string, match: string, reply: Reply, times = 1) =>
    cloudflare.replies.push({ method, match, reply, times });

  it('対象と警告を表示し、実機で通った順番で削除してから setup.json を削除する', async () => {
    await destroy();

    expect(mutations()).toEqual([
      'queues consumer remove iori-queue iori',
      'delete --name iori --force',
      'queues delete iori-queue',
      'queues delete iori-dlq',
      'd1 delete iori-db -y',
      'kv namespace delete --namespace-id kv-id -y',
      'r2 bucket delete iori-uploads',
      'r2 bucket delete iori-event-archive',
    ]);
    const text = output.join('\n');
    expect(text).toContain('https://iori.alice.workers.dev');
    expect(text).toContain('R2: iori-uploads (中身があります)');
    expect(text).toContain('元に戻せません');
    expect(text).toContain('フォロー関係は戻りません');
    expect(text).not.toContain('独自ドメイン');
    expect(questions[0]).toContain('iori');
    expect(existsSync(settingsPath())).toBe(false);
  });

  it('R2 は複数ページのオブジェクトを全件削除し、キーを URL にエンコードして進捗を表示する', async () => {
    await destroy();

    expect(objectDeletes()).toHaveLength(5);
    expect(objectDeletes().map(({ url }) => url)).toContainEqual(
      expect.stringContaining('/objects/uploads/b/thumb%20nail%231.webp'),
    );
    expect(maxInFlight).toBeLessThanOrEqual(4);
    expect(output.join('\n')).toContain('オブジェクトを 5 件削除しました');
  });

  it.each([
    ['入力した名前が違う', [], { answer: 'iori2' }, '一致しない'],
    ['対話できず --confirm が無い', [], { answer: null }, '--confirm'],
    ['--confirm の名前が違う', ['--confirm', 'other'], {}, '一致しない'],
  ])('%sときは、何も削除しない', async (_case, argv, options, message) => {
    expect(await failureOf(destroy(argv, options))).toContain(message);

    expect(mutations()).toEqual([]);
    expect(objectDeletes()).toEqual([]);
    expect(existsSync(settingsPath())).toBe(true);
  });

  it('--confirm が一致すれば、質問せずに削除する', async () => {
    await destroy(['--confirm', 'iori'], { answer: null });

    expect(questions).toEqual([]);
    expect(cloudflare.workers.size).toBe(0);
  });

  it.each([['--yes'], ['--name', 'other'], ['--domain', 'a.example.com']])(
    '%s は受け付けず、Cloudflare に触らない',
    async (...argv) => {
      expect(await failureOf(destroy(argv))).toContain('オプションが正しくありません');
      expect(commandLog).toEqual([]);
    },
  );

  it('--confirm は --destroy 以外では受け付けない', async () => {
    await expect(setup({ argv: ['--confirm', 'iori'], env: {}, run: wrangler, settingsPath: settingsPath() }))
      .rejects.toThrow('--confirm');
    expect(commandLog).toEqual([]);
  });

  it('setup.json が無ければ、何もせず停止する', async () => {
    rmSync(settingsPath());

    expect(await failureOf(destroy())).toContain('削除の対象がありません');
    expect(commandLog).toEqual([]);
  });

  it('別のアカウントでログインしているときは停止する', async () => {
    writeSettings({ accountId: 'ffffffffffffffffffffffffffffffff' });

    expect(await failureOf(destroy())).toContain('前回のアカウント');
    expect(mutations()).toEqual([]);
  });

  it.each([
    ['Worker', () => cloudflare.failures.set('deployments list', failed('fetch failed'))],
    ['Queue', () => cloudflare.failures.set('queues info iori-dlq', failed('fetch failed'))],
    ['D1', () => cloudflare.failures.set('d1 list', failed('fetch failed'))],
    ['KV', () => cloudflare.failures.set('kv namespace list', ok('not json'))],
    ['R2 の有無', () => inject('GET', '/buckets/iori-event-archive', { status: 403 })],
    ['R2 のオブジェクト', () => inject('GET', 'iori-event-archive/objects', { status: 403 })],
  ])('%sの一覧を取得できなければ、何も削除しない', async (_case, arrange) => {
    arrange();

    await expect(destroy()).rejects.toThrow();

    expect(mutations()).toEqual([]);
    expect(objectDeletes()).toEqual([]);
    expect(existsSync(settingsPath())).toBe(true);
  });

  it('接頭辞が同じ別の iori のリソースは削除しない', async () => {
    cloudflare.workers.add('iori-2');
    cloudflare.queues.add('iori-2-queue').add('iori-queue-old');
    cloudflare.databases.push('iori-2-db', 'iori-db-old', 'my-iori-db');
    cloudflare.namespaces.push({ title: 'iori-kv-old', id: 'old' }, { title: 'iori-2-kv', id: 'two' });
    cloudflare.buckets.set('iori-2-uploads', new Set(['x'])).set('iori-uploads-old', new Set(['y']));

    await destroy();

    expect([...cloudflare.workers]).toEqual(['iori-2']);
    expect([...cloudflare.queues]).toEqual(['iori-2-queue', 'iori-queue-old']);
    expect(cloudflare.databases).toEqual(['iori-2-db', 'iori-db-old', 'my-iori-db']);
    expect(cloudflare.namespaces.map(({ id }) => id)).toEqual(['old', 'two']);
    expect([...cloudflare.buckets.keys()]).toEqual(['iori-2-uploads', 'iori-uploads-old']);
    expect(cloudflare.buckets.get('iori-2-uploads')!.size).toBe(1);
  });

  it('同じ title の KV が複数あれば、何も削除しない', async () => {
    cloudflare.namespaces.push({ title: 'iori-kv', id: 'another' });

    expect(await failureOf(destroy())).toContain('複数');
    expect(mutations()).toEqual([]);
  });

  it('途中で失敗したら残りを示して止まり、再実行で続きから削除する', async () => {
    cloudflare.failures.set('d1 delete', failed('temporary error'));

    const message = await failureOf(destroy());

    expect(message).toContain('D1: iori-db');
    expect(message).toContain('KV: iori-kv');
    expect(message).toContain('R2: iori-uploads');
    expect(message).not.toContain('Worker: iori');
    expect(existsSync(settingsPath())).toBe(true);

    cloudflare.failures.clear();
    commandLog = [];
    await destroy();

    expect(mutations()).toEqual([
      'd1 delete iori-db -y',
      'kv namespace delete --namespace-id kv-id -y',
      'r2 bucket delete iori-uploads',
      'r2 bucket delete iori-event-archive',
    ]);
    expect(existsSync(settingsPath())).toBe(false);
  });

  it('consumer の登録が既に無くても、続けて削除する', async () => {
    cloudflare.consumers.clear();

    await destroy();

    expect(cloudflare.workers.size).toBe(0);
  });

  it('削除に成功しても一覧に残るものがあれば、setup.json を残す', async () => {
    cloudflare.failures.set('queues delete iori-dlq', ok());

    expect(await failureOf(destroy())).toContain('Queue: iori-dlq');
    expect(existsSync(settingsPath())).toBe(true);
  });

  it('削除の後に一覧を取得できなければ、setup.json を残す', async () => {
    const done = setup({
      argv: ['--destroy', '--confirm', 'iori'],
      env: { LANG: 'ja_JP.UTF-8' },
      run: (args) => {
        if (args.join(' ').startsWith('kv namespace delete')) {
          cloudflare.failures.set('d1 list', failed('fetch failed'));
        }
        return wrangler(args);
      },
      fetchImpl,
      settingsPath: settingsPath(),
      accountConfigPath: accountConfigPath(),
      log: (message) => output.push(message),
    });

    expect(await failureOf(done)).toContain('削除の結果を確認できない');
    expect(existsSync(settingsPath())).toBe(true);
  });

  it('429 と 5xx は、Retry-After か間隔を広げて再試行する', async () => {
    inject('DELETE', '/objects/c', { status: 429, retryAfter: '7' });
    inject('DELETE', '/objects/d', { status: 503 }, 2);

    await destroy();

    expect(waits).toEqual(expect.arrayContaining([7000, 1000, 2000]));
    expect(cloudflare.buckets.size).toBe(0);
  });

  it('再試行は回数を限り、削除できないバケットと setup.json を残す', async () => {
    inject('DELETE', '/objects/c', { status: 500 }, 100);

    const message = await failureOf(destroy());

    expect(message).toContain('HTTP 500');
    expect(message).toContain('R2: iori-uploads');
    expect(objectDeletes().filter(({ url }) => url.endsWith('/objects/c'))).toHaveLength(6);
    expect(existsSync(settingsPath())).toBe(true);
  });

  it('トークンが期限切れになったら、取り直して続ける', async () => {
    inject('DELETE', '/objects/c', { status: 401 });

    await destroy();

    expect(requests.at(-1)!.authorization).toBe('Bearer hidden-token-2');
    expect(cloudflare.buckets.size).toBe(0);
  });

  it('バケットを削除できなければ、ダッシュボードでの操作を案内する', async () => {
    cloudflare.multipartLeft.add('iori-uploads');

    const message = await failureOf(destroy());

    expect(message).toContain('マルチパート');
    expect(message).toContain('ダッシュボードの R2');
    expect(existsSync(settingsPath())).toBe(true);
  });

  it('トークンは出力にもエラーにも現れない', async () => {
    cloudflare.failures.set('kv namespace delete', failed('request with hidden-token-1 failed'));

    const message = await failureOf(destroy());

    expect(output.join('\n')).toContain('request with *** failed');
    expect([...output, message, ...commandLog].join('\n')).not.toContain('hidden-token');
  });

  it('独自ドメインは、割り当てと DNS レコードの確認を案内する', async () => {
    writeSettings({ origin: 'https://social.example.com', deployed: false });

    await destroy([], { env: { CI: 'true', IORI_INTEREST_FEED_URL: 'http://invalid.example.com' } });

    expect(output.join('\n')).toContain('独自ドメイン social.example.com');
    expect(output.join('\n')).toContain('DNS レコード');
  });

  it('削除するリソースが無くても、名前を確認してから setup.json を削除する', async () => {
    cloudflare = { ...createCloudflare(), workers: new Set(), queues: new Set(), consumers: new Map() };
    cloudflare.databases = [];
    cloudflare.namespaces = [];
    cloudflare.buckets = new Map();

    await destroy();

    expect(mutations()).toEqual([]);
    expect(questions).toHaveLength(1);
    expect(existsSync(settingsPath())).toBe(false);
  });

  it('すべての wrangler コマンドに、保存したアカウントの設定を --config で渡す', async () => {
    await destroy();

    expect(unscoped).toEqual(['whoami --json', 'auth token --json']);
    expect(JSON.parse(readFileSync(accountConfigPath(), 'utf8'))).toEqual({ account_id: ACCOUNT_ID });
    expect(statSync(accountConfigPath()).mode & 0o777).toBe(0o600);
  });

  it.each(['..', '.', '../../iori-2-uploads/objects/x', 'a/../b', 'a/./b', ''])(
    'キー "%s" は削除を送らず、ダッシュボードでの削除を案内する',
    async (key) => {
      cloudflare.buckets.set('iori-uploads', new Set(['first', key]));

      const message = await failureOf(destroy());

      expect(message).toContain('ダッシュボードの R2');
      expect(objectDeletes()).toEqual([]);
      expect(cloudflare.buckets.get('iori-uploads')!.size).toBe(2);
    },
  );

  it.each([
    ['consumer を外した後に Worker の削除が失敗', 'delete --name', true],
    ['Worker の削除より後の失敗', 'd1 delete', false],
  ])('%sしたときの案内', async (_case, prefix, stopped) => {
    cloudflare.failures.set(prefix, failed('temporary error'));

    const message = await failureOf(destroy());

    expect(message.includes('配送は止まっています')).toBe(stopped);
    expect(message).toContain('destroy を実行');
  });

  it('最初の削除の前に削除中の印を書き、再実行で削除を終えられる', async () => {
    cloudflare.failures.set('d1 delete', failed('temporary error'));
    await failureOf(destroy());

    expect(marks[0]).toBe(true);
    expect(savedSettings().destroying).toBe(true);
    cloudflare.failures.clear();
    await destroy();
    expect(existsSync(settingsPath())).toBe(false);
  });

  const onlyWorker = () => {
    cloudflare.queues.clear();
    cloudflare.consumers.clear();
  };

  it.each([
    ['consumer の解除', 'queues consumer remove', () => {}],
    ['Worker の削除', 'delete --name', onlyWorker],
  ])('最初の%sが失敗して何も消えていなければ、削除中の印を消す', async (_case, prefix, arrange) => {
    arrange();
    cloudflare.failures.set(prefix, failed('temporary error'));

    await failureOf(destroy());

    expect(marks).toEqual([true]);
    expect(savedSettings().destroying).toBeUndefined();
  });

  it('consumer の解除が失敗したら、配送が止まっている可能性と元に戻す方法を示す', async () => {
    cloudflare.failures.set('queues consumer remove', failed('timeout'));

    const message = await failureOf(destroy());

    expect(message).toContain('配送が止まっている可能性');
    expect(message).toContain('iori deploy');
  });

  it('前の実行で付いた印は、最初の削除が失敗しても消さない', async () => {
    writeSettings({ destroying: true });
    cloudflare.failures.set('queues consumer remove', failed('temporary error'));

    await failureOf(destroy());

    expect(savedSettings().destroying).toBe(true);
  });

  it('最初のコマンドが失敗しても対象が消えていれば、印を残す', async () => {
    onlyWorker();
    const done = setup({
      argv: ['--destroy', '--confirm', 'iori'],
      env: { LANG: 'ja_JP.UTF-8' },
      run: (args) => {
        const result = wrangler(args);
        return args[0] === 'delete' ? failed('failed after deleting') : result;
      },
      fetchImpl,
      settingsPath: settingsPath(),
      accountConfigPath: accountConfigPath(),
      log: (message) => output.push(message),
    });

    await failureOf(done);

    expect(savedSettings().destroying).toBe(true);
  });

  it('最初の手順で一部のオブジェクトを削除していれば、印を残す', async () => {
    onlyWorker();
    cloudflare.workers.clear();
    cloudflare.databases = [];
    cloudflare.namespaces = [];
    inject('DELETE', '/objects/d', { status: 400 });

    await failureOf(destroy());

    expect(savedSettings().destroying).toBe(true);
  });

  it.each([
    ['すべて残っている', () => {}],
    ['consumer の登録だけが外れている', () => cloudflare.consumers.clear()],
  ])('%sとき、--cancel は印を消して deploy を案内し、何も削除しない', async (_case, arrange) => {
    writeSettings({ destroying: true });
    arrange();

    await destroy(['--cancel']);

    expect(savedSettings().destroying).toBeUndefined();
    expect(output.join('\n')).toContain('iori deploy');
    expect(output.join('\n')).toContain('consumer の登録');
    expect(mutations()).toEqual([]);
    expect(questions).toEqual([]);
  });

  it.each([
    ['Worker: iori', () => cloudflare.workers.clear()],
    ['D1: iori-db', () => (cloudflare.databases = [])],
    ['KV: iori-kv', () => (cloudflare.namespaces = [])],
    ['Queue: iori-queue', () => cloudflare.queues.delete('iori-queue')],
    ['Queue: iori-dlq', () => cloudflare.queues.delete('iori-dlq')],
    ['R2: iori-uploads', () => cloudflare.buckets.delete('iori-uploads')],
    ['R2: iori-event-archive', () => cloudflare.buckets.delete('iori-event-archive')],
    ['R2: iori-uploads', () => (cloudflare.r2Enabled = false)],
  ])('%s が欠けていれば、--cancel は示して停止し、印を残す', async (label, arrange) => {
    writeSettings({ destroying: true });
    arrange();

    expect(await failureOf(destroy(['--cancel']))).toContain(label);
    expect(savedSettings().destroying).toBe(true);
    expect(mutations()).toEqual([]);
  });

  it('--cancel は --confirm と併用できず、--destroy 以外でも受け付けない', async () => {
    expect(await failureOf(destroy(['--cancel', '--confirm', 'iori']))).toContain('--confirm');
    await expect(setup({ argv: ['--cancel'], env: {}, run: wrangler, settingsPath: settingsPath() }))
      .rejects.toThrow('--cancel');
    expect(commandLog).toEqual([]);
  });

  it('名前が一致しなければ、削除中の印を書かない', async () => {
    await failureOf(destroy([], { answer: 'other' }));

    expect(savedSettings().destroying).toBeUndefined();
  });

  const bucketDeletes = () =>
    requests.filter(({ method, url }) => method === 'DELETE' && url.endsWith('/buckets/iori-uploads'));

  it('バケットの削除の 429 と 5xx は再試行する', async () => {
    inject('DELETE', '/buckets/iori-uploads', { status: 429, retryAfter: '3' });
    cloudflare.replies.push({ method: 'DELETE', match: '/buckets/iori-event', reply: { status: 502 }, times: 1 });
    cloudflare.buckets.set('iori-uploads', new Set());

    await destroy();

    expect(cloudflare.buckets.size).toBe(0);
  });

  it('空でないこと以外が原因なら、マルチパートを案内しない', async () => {
    cloudflare.buckets.set('iori-uploads', new Set());
    inject('DELETE', '/buckets/iori-uploads', { status: 500 }, 100);

    const message = await failureOf(destroy());

    expect(message).toContain('HTTP 500');
    expect(message).not.toContain('マルチパート');
    expect(bucketDeletes()).toHaveLength(6);
  });

  it.each([
    ['オブジェクトの削除で 5xx の後', 'DELETE', '/objects/c', true],
    ['バケットの有無の確認', 'GET', '/buckets/iori-uploads', false],
  ])('%sに 401 が返っても、トークンを取り直して続ける', async (_case, method, match, afterError) => {
    if (afterError) inject(method, match, { status: 503 });
    inject(method, match, { status: 401 });

    await destroy();

    expect(cloudflare.tokens).toBe(2);
    expect(cloudflare.buckets.size).toBe(0);
  });

  it('取り直しても 401 が続けば、停止する', async () => {
    inject('DELETE', '/objects/c', { status: 401 }, 100);

    expect(await failureOf(destroy())).toContain('HTTP 401');
    expect(cloudflare.tokens).toBe(2);
  });

  it.each([
    ['Service Binding', () => cloudflare.references = { services: { incoming: [{ service: 'other-app' }] } }],
    ['Durable Object', () => cloudflare.references = { durable_objects: [{ service: 'other-app' }] }],
    ['Dispatch Outbound', () => cloudflare.references = { dispatch_outbounds: [{ service: 'other-app' }] }],
    ['Tail Worker', () => cloudflare.tails = [{ producer: { script: 'other-app' } }]],
  ])('別の Worker が %s で参照していれば、質問する前に停止する', async (kind, arrange) => {
    arrange();

    const message = await failureOf(destroy());

    expect(message).toContain(`Worker other-app (${kind})`);
    expect(questions).toEqual([]);
    expect(mutations()).toEqual([]);
  });

  it('自分自身への参照は、削除を妨げない', async () => {
    cloudflare.references = { services: { incoming: [{ service: 'iori' }] }, durable_objects: [{ service: 'iori' }] };

    await destroy();

    expect(cloudflare.workers.size).toBe(0);
  });

  it.each(['/references', '/tails/by-consumer/'])(
    '%s が 403 なら、権限の不足と wrangler login を示して停止する',
    async (path) => {
      inject('GET', path, { status: 403, body: { success: false } });

      const message = await failureOf(destroy());

      expect(message).toContain('権限が不足');
      expect(message).toContain('CLOUDFLARE_API_TOKEN');
      expect(message).toContain('wrangler login');
      expect(mutations()).toEqual([]);
    },
  );

  it('参照元の確認が 403 以外で失敗しても、何も削除しない', async () => {
    inject('GET', '/references', { status: 400, body: { success: false } });

    expect(await failureOf(destroy())).toContain('参照元を確認できない');
    expect(mutations()).toEqual([]);
  });

  it('R2 が無効なアカウントでは、バケットが無いとみなして続ける', async () => {
    cloudflare.r2Enabled = false;

    await destroy();

    expect(mutations().at(-1)).toContain('kv namespace delete');
    expect(objectDeletes()).toEqual([]);
    expect(existsSync(settingsPath())).toBe(false);
  });
});
