import { createECDH } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { decodeAesGcmKey } from '../../src/adaptor/crypto/aesGcmCipher.ts';
import type { WranglerOptions, WranglerResult } from '../deploy.ts';
import { deploy } from '../deploy.ts';
import { secretGenerators, setup } from '../setup.ts';

const TOKEN = 'oauth-token-that-must-stay-hidden';
const ACCOUNT_ID = '0123456789abcdef0123456789abcdef';

const ok = (stdout = ''): WranglerResult => ({ status: 0, stdout, stderr: '' });
const failed = (stderr = ''): WranglerResult => ({ status: 1, stdout: '', stderr });

const createCloudflare = () => ({
  workers: new Set<string>(),
  databases: [] as string[],
  namespaces: [] as string[],
  buckets: new Set<string>(),
  queues: new Set<string>(),
  secrets: new Map<string, string>(),
  subdomain: 'alice' as string | undefined,
  r2Enabled: true,
  failures: new Map<string, WranglerResult>(),
  deployments: 0,
  declineDeploy: false,
});

describe('setup', () => {
  let root: string;
  let cloudflare: ReturnType<typeof createCloudflare>;
  let calls: { args: string[]; options: WranglerOptions | undefined; given: string[] }[];
  let output: string[];
  let questions: string[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'iori-setup-test-'));
    cloudflare = createCloudflare();
    calls = [];
    output = [];
    questions = [];
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const settingsPath = () => join(root, 'setup.json');
  const commands = () => calls.map(({ args }) => args.join(' '));
  const creations = () => commands().filter((command) => / create /.test(command));
  const deployed = () => commands().some((command) => command.startsWith('deploy '));

  const accountConfigPath = () => join(root, 'wrangler.account.json');

  const wrangler = (given: readonly string[], options?: WranglerOptions): WranglerResult => {
    const at = given.indexOf(accountConfigPath());
    const args = at < 0 ? [...given] : [...given.slice(0, at - 1), ...given.slice(at + 1)];
    calls.push({ args, options, given: [...given] });
    const command = args.join(' ');
    for (const [prefix, result] of cloudflare.failures) {
      if (command.startsWith(prefix)) return result;
    }
    if (command === 'whoami --json') {
      return ok(JSON.stringify({ loggedIn: true, accounts: [{ id: ACCOUNT_ID, name: 'Alice' }] }));
    }
    if (command === 'auth token --json') return ok(JSON.stringify({ type: 'oauth', token: TOKEN }));
    if (command.startsWith('deployments list')) {
      return cloudflare.workers.has(args[3])
        ? ok(JSON.stringify([{ id: `deployment-${cloudflare.deployments}` }]))
        : failed('This Worker does not exist on your account. [code: 10007]');
    }
    if (command === 'd1 list --json') {
      return ok(JSON.stringify(cloudflare.databases.map((name, index) => ({ name, uuid: `d1-${index}` }))));
    }
    if (command === 'kv namespace list') {
      return ok(JSON.stringify(cloudflare.namespaces.map((title, index) => ({ title, id: `kv-${index}` }))));
    }
    if (command.startsWith('d1 create')) cloudflare.databases.push(args[2]);
    if (command.startsWith('kv namespace create')) cloudflare.namespaces.push(args[3]);
    if (command.startsWith('r2 bucket create')) cloudflare.buckets.add(args[3]);
    if (command.startsWith('queues create')) cloudflare.queues.add(args[2]);
    if (command.startsWith('queues info')) {
      return cloudflare.queues.has(args[2])
        ? ok(`Queue Name: ${args[2]}\n`)
        : failed(`Queue "${args[2]}" does not exist. To create it, run: wrangler queues create ${args[2]}`);
    }
    if (command.startsWith('deploy ') && !cloudflare.declineDeploy) {
      cloudflare.workers.add('iori');
      cloudflare.deployments += 1;
    }
    if (command.startsWith('secret list')) {
      return ok(JSON.stringify([...cloudflare.secrets.keys()].map((name) => ({ name, type: 'secret_text' }))));
    }
    if (command.startsWith('secret bulk')) {
      for (const [name, value] of Object.entries<string>(JSON.parse(options?.input ?? '{}'))) {
        cloudflare.secrets.set(name, value);
      }
    }
    return ok('[{"success":true,"results":[]}]');
  };

  const respond = (status: number, body: unknown) => Promise.resolve({ status, json: () => Promise.resolve(body) });

  const fetchImpl = (url: string, init: { method?: string; body?: string }) => {
    if (url.endsWith('/readyz')) return respond(200, {});
    if (url.endsWith('/workers/subdomain')) {
      if (init.method === 'PUT') cloudflare.subdomain = JSON.parse(init.body ?? '{}').subdomain;
      return cloudflare.subdomain === undefined
        ? respond(404, { success: false, errors: [{ code: 10007 }] })
        : respond(200, { success: true, result: { subdomain: cloudflare.subdomain } });
    }
    if (!cloudflare.r2Enabled) return respond(403, { success: false, errors: [{ code: 10042 }] });
    const bucket = url.split('/').at(-1) ?? '';
    return cloudflare.buckets.has(bucket) ? respond(200, { success: true }) : respond(404, { success: false });
  };

  const runSetup = (
    argv: string[] = [],
    { answers = ['', 'y'], env = {}, run = wrangler, terminal = true }: {
      answers?: string[];
      env?: Record<string, string>;
      run?: typeof wrangler;
      terminal?: boolean;
    } = {},
  ) => {
    const remaining = [...answers];
    return setup({
      argv,
      env: { LANG: 'ja_JP.UTF-8', ...env },
      run,
      fetchImpl,
      settingsPath: settingsPath(),
      accountConfigPath: accountConfigPath(),
      terminal,
      ask: (question) => {
        questions.push(question);
        return Promise.resolve(remaining.shift());
      },
      deployImpl: (options) =>
        deploy({
          ...options,
          loadPlugins: () => Promise.resolve([]),
          outputDirectory: join(root, 'out'),
          pluginMigrationsDirectory: join(root, 'plugin-migrations'),
        }),
      sleep: () => Promise.resolve(),
      log: (message) => output.push(message),
    });
  };

  const renderedConfig = () => JSON.parse(readFileSync(join(root, 'out/wrangler.deploy.jsonc'), 'utf8'));
  const inviteUrl = () =>
    `https://iori.alice.workers.dev/sign-up?invite=${cloudflare.secrets.get('IORI_OWNER_INVITE_CODE')}`;

  it('初回の実行は、リソースと secret をそろえて招待 URL を表示し、AI bot を無効にする', async () => {
    await runSetup();

    expect(cloudflare.databases).toEqual(['iori-db']);
    expect(cloudflare.namespaces).toEqual(['iori-kv']);
    expect([...cloudflare.buckets]).toEqual(['iori-uploads', 'iori-event-archive']);
    expect([...cloudflare.queues]).toEqual(['iori-queue', 'iori-dlq']);
    expect(cloudflare.secrets.size).toBe(4);
    expect(output.join('\n')).toContain(inviteUrl());
    expect(renderedConfig().vars.IORI_AI_AGENT_BOT).toBe('disabled');
    expect(renderedConfig().routes).toBeUndefined();
    expect(statSync(settingsPath()).mode & 0o777).toBe(0o600);
  });

  it('再実行は何も作らず、質問せず、既存の secret を上書きしない', async () => {
    await runSetup();
    const secrets = new Map(cloudflare.secrets);
    calls = [];
    output = [];
    questions = [];

    await runSetup();

    expect(cloudflare.secrets).toEqual(secrets);
    expect(creations()).toEqual([]);
    expect(commands().some((command) => command.startsWith('secret bulk'))).toBe(false);
    expect(questions).toEqual([]);
    expect(output.join('\n')).not.toContain('invite=');
    expect(output.join('\n')).toContain('npx github:iwasa-kosui/iori invite');
  });

  it('--new-invite は招待コードだけを作り直し、何も作らず、配備もしない', async () => {
    await runSetup();
    const before = new Map(cloudflare.secrets);
    calls = [];
    output = [];

    await runSetup(['--new-invite']);

    expect(creations()).toEqual([]);
    expect(deployed()).toBe(false);
    expect(commands().some((command) => command.startsWith('d1 '))).toBe(false);

    const changed = [...cloudflare.secrets].filter(([name, value]) => before.get(name) !== value).map(([name]) => name);
    expect(changed).toEqual(['IORI_OWNER_INVITE_CODE']);
    expect(output.join('\n')).toContain(inviteUrl());
  });

  it.each(['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'])(
    'VAPID の鍵が %s だけなら、secret を登録せずに停止する',
    async (name) => {
      cloudflare.secrets.set(name, 'existing');

      await expect(runSetup()).rejects.toThrow('VAPID');
      expect([...cloudflare.secrets]).toEqual([[name, 'existing']]);
    },
  );

  it.each([
    ['D1 の一覧の取得に失敗する', 'd1 list', failed('network error'), 'd1'],
    ['KV の一覧が JSON ではない', 'kv namespace list', ok('not json'), 'kv'],
    ['Queue の確認が通信で失敗する', 'queues info', failed('fetch failed'), 'queues'],
    ['secret の一覧の取得に失敗する', 'secret list', failed('fetch failed'), 'secret'],
  ])('%sときは、その対象を作成せずに停止する', async (_case, prefix, result, target) => {
    cloudflare.failures.set(prefix, result);

    await expect(runSetup()).rejects.toThrow();
    const written = commands().filter((command) => / (create|bulk) /.test(command));
    expect(written.filter((command) => command.startsWith(target))).toEqual([]);
  });

  it('再実行で同じ名前の KV が複数あれば、作成せずに停止する', async () => {
    cloudflare.failures.set('kv namespace create', failed('temporary error'));
    await expect(runSetup()).rejects.toThrow('kv namespace create');
    cloudflare.failures.clear();
    cloudflare.namespaces.push('iori-kv', 'iori-kv');
    calls = [];

    await expect(runSetup()).rejects.toThrow('複数');
    expect(creations().filter((command) => command.startsWith('kv'))).toEqual([]);
  });

  it.each([
    ['同じ名前の Worker がある', () => cloudflare.workers.add('iori')],
    ['同じ名前の D1 がある', () => cloudflare.databases.push('iori-db')],
    ['Worker の有無を確認できない', () => cloudflare.failures.set('deployments list', failed('[code: 10000]'))],
  ])('初回に%sときは、何も作らず、設定も残さずに停止する', async (_case, arrange) => {
    arrange();

    await expect(runSetup()).rejects.toThrow();
    expect(creations()).toEqual([]);
    expect(deployed()).toBe(false);
    expect(() => statSync(settingsPath())).toThrow();
  });

  it.each([
    ['KV', () => cloudflare.namespaces.push('iori-kv')],
    ['アップロード用の R2', () => cloudflare.buckets.add('iori-uploads')],
    ['アーカイブ用の R2', () => cloudflare.buckets.add('iori-event-archive')],
    ['Queue', () => cloudflare.queues.add('iori-queue')],
    ['dead letter の Queue', () => cloudflare.queues.add('iori-dlq')],
  ])('初回に同じ名前の%sがあれば、何も作らず、設定も残さず、--name を案内する', async (_case, arrange) => {
    arrange();

    await expect(runSetup()).rejects.toThrow('--name');
    expect(creations()).toEqual([]);
    expect(deployed()).toBe(false);
    expect(() => statSync(settingsPath())).toThrow();
  });

  const savedSettings = () => JSON.parse(readFileSync(settingsPath(), 'utf8'));

  const failFirstDeploy = async (argv: string[]) => {
    cloudflare.failures.set('deploy ', failed('domain error'));
    await expect(runSetup(argv)).rejects.toThrow('配備に失敗しました');
    cloudflare.failures.clear();
  };

  it('初回の配備が成功するまでは、ドメインを指定し直せる', async () => {
    await failFirstDeploy(['--domain', 'wrong.example.com']);
    expect(savedSettings().deployed).toBeUndefined();

    await runSetup(['--domain', 'social.example.com']);

    expect(savedSettings()).toMatchObject({ origin: 'https://social.example.com', deployed: true });
    expect(renderedConfig().routes).toEqual([{ pattern: 'social.example.com', custom_domain: true }]);
    await expect(runSetup(['--domain', 'wrong.example.com'])).rejects.toThrow('パスキー');
    await expect(runSetup(['--workers-dev'])).rejects.toThrow('パスキー');
  });

  it('初回の配備が成功するまでは、独自ドメインから workers.dev に切り替えられる', async () => {
    await failFirstDeploy(['--domain', 'wrong.example.com']);

    await runSetup(['--workers-dev']);

    expect(savedSettings().origin).toBe('https://iori.alice.workers.dev');
    expect(renderedConfig().routes).toBeUndefined();
    expect(renderedConfig().workers_dev).toBe(true);
  });

  const previousDomainNotice = (host: string) => `前のドメイン ${host} が割り当て済みなら`;

  it.each([
    ['workers.dev', ['--workers-dev']],
    ['別のドメイン', ['--domain', 'social.example.com']],
  ])('%sに切り替えた後に失敗しても、前のドメインの削除の案内を完了時に1回だけ表示する', async (_case, argv) => {
    await failFirstDeploy(['--domain', 'wrong.example.com']);
    await failFirstDeploy(argv);
    cloudflare.failures.set('secret list', failed('fetch failed'));
    await expect(runSetup()).rejects.toThrow('secret list');
    cloudflare.failures.clear();
    output = [];

    await runSetup();

    expect(output.join('\n')).toContain(previousDomainNotice('wrong.example.com'));
    expect(output.join('\n')).not.toContain(previousDomainNotice('social.example.com'));
    output = [];
    await runSetup();
    expect(output.join('\n')).not.toContain('前のドメイン');
  });

  it('前のドメインに戻した場合は、削除を案内しない', async () => {
    await failFirstDeploy(['--domain', 'social.example.com']);
    await failFirstDeploy(['--workers-dev']);

    await runSetup(['--domain', 'social.example.com']);

    expect(output.join('\n')).not.toContain('前のドメイン');
  });

  it('--no-ai-bot は、有効にした AI bot を無効にして保存する', async () => {
    await runSetup(['--ai-bot']);
    await runSetup();
    expect(renderedConfig().vars.IORI_AI_AGENT_BOT).toBe('enabled');

    await runSetup(['--no-ai-bot']);
    await runSetup();

    expect(renderedConfig().vars.IORI_AI_AGENT_BOT).toBe('disabled');
    expect(savedSettings().aiBot).toBe(false);
  });

  it('IORI_INTEREST_FEED_URL は保存して使い回し、指定で更新し、空文字で消去する', async () => {
    const feedUrl = () => renderedConfig().vars.IORI_INTEREST_FEED_URL;
    const deployWith = (value?: string) =>
      runSetup([], { env: value === undefined ? {} : { IORI_INTEREST_FEED_URL: value } });

    await deployWith('https://a.example.com/feed.xml');
    await deployWith();
    expect(feedUrl()).toBe('https://a.example.com/feed.xml');

    await deployWith('https://b.example.com/feed.xml');
    await deployWith();
    expect(feedUrl()).toBe('https://b.example.com/feed.xml');

    await deployWith('');
    await deployWith();
    expect(feedUrl()).toBe('');
    expect(savedSettings().interestFeedUrl).toBeUndefined();
  });

  it('https でない IORI_INTEREST_FEED_URL は、保存せず、Cloudflare に触らずに拒否する', async () => {
    await expect(runSetup([], { env: { IORI_INTEREST_FEED_URL: 'http://a.example.com/feed.xml' } })).rejects.toThrow(
      'IORI_INTEREST_FEED_URL',
    );
    expect(calls).toEqual([]);
    expect(() => statSync(settingsPath())).toThrow();
  });

  it('端末でないときは、独自ドメインを初めて割り当てる前に、何も作らず停止する', async () => {
    const condition = { terminal: false, env: { GITHUB_ACTIONS: 'true' } };
    await expect(runSetup(['--domain', 'social.example.com', '--yes'], condition)).rejects.toThrow('DNS レコード');
    expect(calls).toEqual([]);

    await failFirstDeploy(['--domain', 'social.example.com']);
    calls = [];
    await expect(runSetup([], condition)).rejects.toThrow('DNS レコード');
    expect(calls).toEqual([]);
  });

  const deployEnvironments = () => calls.filter(({ args }) => args[0] === 'deploy').map(({ options }) => options?.env);

  it.each<Record<string, string>>([{ CI: 'true' }, { GITHUB_ACTIONS: 'true' }, { TEAMCITY_VERSION: '1' }])(
    '%o があっても、独自ドメインを初めて割り当てる deploy は wrangler の CI 判定を止める',
    async (env) => {
      await runSetup(['--domain', 'social.example.com'], { env });
      await runSetup([], { env });

      expect(deployEnvironments()).toEqual([{ CI: 'false' }, undefined]);
    },
  );

  it('確認画面に既定のタイムゾーンを表示し、--time-zone の指定を保存して使い続ける', async () => {
    const timeZone = () => renderedConfig().vars.DEFAULT_TIME_ZONE;

    await runSetup(['--time-zone', 'America/New_York']);
    expect(output.join('\n')).toContain('既定のタイムゾーン: America/New_York (変更は --time-zone');
    await runSetup();
    expect(timeZone()).toBe('America/New_York');

    await runSetup(['--time-zone', 'Europe/Paris']);
    await runSetup();
    expect(timeZone()).toBe('Europe/Paris');
    expect(savedSettings().timeZone).toBe('Europe/Paris');
  });

  it('--time-zone が無ければ、実行した端末のタイムゾーンを表示する', async () => {
    await runSetup();

    expect(output.join('\n')).toContain(`既定のタイムゾーン: ${new Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  });

  it('初回の配備が成功する前に --name を変えると、やり直す手順を示し、成功後は示さない', async () => {
    const messageFor = () => runSetup(['--name', 'other']).then(() => '', (error: Error) => error.message);
    await failFirstDeploy([]);

    const before = await messageFor();
    expect(before).toContain(`${settingsPath()} を削除`);
    expect(before).toContain('ダッシュボード');

    await runSetup();
    const after = await messageFor();
    expect(after).toContain('前回の名前は "iori"');
    expect(after).not.toContain(settingsPath());
  });

  it('端末でなくても、workers.dev への配備と、割り当て済みの独自ドメインの更新はできる', async () => {
    await runSetup(['--yes'], { terminal: false });
    rmSync(settingsPath());
    cloudflare = createCloudflare();
    await runSetup(['--domain', 'social.example.com']);
    calls = [];

    await runSetup([], { terminal: false });

    expect(deployed()).toBe(true);
  });

  it('wrangler deploy が終了コード 0 でも新しい版が無ければ、完了と表示せずに停止する', async () => {
    cloudflare.declineDeploy = true;

    await expect(runSetup()).rejects.toThrow('データベースの更新は適用済み');

    expect(output.join('\n')).not.toContain('完了しました');
    expect(savedSettings().deployed).toBeUndefined();
    cloudflare.declineDeploy = false;
    await runSetup();
    cloudflare.declineDeploy = true;
    await expect(runSetup()).rejects.toThrow('新しい版はデプロイされていません');
  });

  it('設定ファイルの場所は IORI_SETTINGS_PATH で指定できる', async () => {
    const path = join(root, 'elsewhere', 'setup.json');

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '{}');

    await expect(setup({ argv: [], env: { LANG: 'ja_JP.UTF-8', IORI_SETTINGS_PATH: path }, run: wrangler }))
      .rejects.toThrow(path);
    expect(calls).toEqual([]);
  });

  it('アカウントに依存するコマンドは、すべて保存するアカウントの設定を --config で渡す', async () => {
    await runSetup();
    await runSetup(['--new-invite']);

    const unscoped = calls.filter(({ given }) => !given.includes('--config')).map(({ args }) => args.join(' '));
    expect([...new Set(unscoped)]).toEqual(['whoami --json', 'auth token --json']);
    expect(JSON.parse(readFileSync(accountConfigPath(), 'utf8'))).toEqual({ account_id: ACCOUNT_ID });
    expect(statSync(accountConfigPath()).mode & 0o777).toBe(0o600);
  });

  it('初回にデプロイが1件も無い同名の Worker があれば、上書きせずに停止する', async () => {
    cloudflare.failures.set('deployments list', ok('[]'));

    await expect(runSetup()).rejects.toThrow('既に存在する');
    expect(creations()).toEqual([]);
  });

  it('削除の途中の印があれば、deploy も invite も停止して destroy を案内する', async () => {
    await runSetup();
    writeFileSync(
      settingsPath(),
      JSON.stringify({ ...JSON.parse(readFileSync(settingsPath(), 'utf8')), destroying: true }),
    );
    calls = [];

    await expect(runSetup()).rejects.toThrow('iori destroy --cancel');
    await expect(runSetup(['--new-invite'])).rejects.toThrow('iori destroy');
    expect(calls).toEqual([]);
  });

  it('保存済みと違うドメインは、Cloudflare に触らずに拒否する', async () => {
    await runSetup();
    calls = [];

    await expect(runSetup(['--domain', 'social.example.com'])).rejects.toThrow('パスキー');
    expect(calls).toEqual([]);
  });

  it('途中で失敗しても、再実行は質問せずに続きから進む', async () => {
    cloudflare.failures.set('r2 bucket create iori-event-archive', failed('temporary error'));
    await expect(runSetup()).rejects.toThrow('r2 bucket create');
    cloudflare.failures.clear();
    calls = [];
    questions = [];

    await runSetup();

    expect(questions).toEqual([]);
    expect(creations()).toEqual([
      'r2 bucket create iori-event-archive',
      'queues create iori-queue',
      'queues create iori-dlq',
    ]);
    expect(output.join('\n')).toContain(inviteUrl());
  });

  it('R2 が無効なら、有効にする手順を示して停止する', async () => {
    cloudflare.r2Enabled = false;

    await expect(runSetup()).rejects.toThrow('R2 が有効になっていません');
    expect(creations().filter((command) => command.startsWith('r2'))).toEqual([]);
  });

  it('確認で y 以外を答えると、何も作らない', async () => {
    await expect(runSetup([], { answers: ['', ''] })).rejects.toThrow('中止');
    expect(creations()).toEqual([]);
  });

  it('トークンと生成した秘密値は、出力、保存したファイル、コマンド引数に現れない', async () => {
    let sent = '';
    const echo = (args: readonly string[], options?: WranglerOptions) => {
      sent = options?.input ?? sent;
      return args[1] === 'bulk' ? failed(`request failed: ${TOKEN} ${options?.input}`) : wrangler(args, options);
    };

    await expect(runSetup([], { run: echo })).rejects.toThrow('secret bulk');

    const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .map((file) => join(root, file))
      .filter((path) => statSync(path).isFile())
      .map((path) => readFileSync(path, 'utf8'));
    const visible = [...output, ...files, ...commands()].join('\n');
    expect(output.join('\n')).toContain('request failed');
    for (const value of [TOKEN, ...Object.values<string>(JSON.parse(sent))]) {
      expect(visible).not.toContain(value);
    }
  });

  it('--ai-bot と --domain は、配備する設定に反映する', async () => {
    await runSetup(['--ai-bot', '--domain', 'social.example.com', '--yes']);

    expect(renderedConfig().vars.IORI_AI_AGENT_BOT).toBe('enabled');
    expect(renderedConfig().vars.ORIGIN).toBe('https://social.example.com');
    expect(renderedConfig().routes).toEqual([{ pattern: 'social.example.com', custom_domain: true }]);
    expect(renderedConfig().workers_dev).toBe(false);
  });

  it('確認の自動応答は migration にだけ使い、wrangler deploy には使わない', async () => {
    await runSetup();

    const ciOf = (prefix: string) =>
      calls.filter(({ args }) => args.join(' ').startsWith(prefix)).map(({ options }) => options?.env?.CI);
    expect(ciOf('d1 migrations')).toEqual(['true']);
    expect(ciOf('deploy ')).toEqual([undefined]);
  });

  it('利用者の環境に残った ID の指定は、配備に使わない', async () => {
    await runSetup([], { env: { IORI_D1_DATABASE_ID: 'other-db', IORI_KV_NAMESPACE_ID: 'other-kv' } });

    expect(renderedConfig().d1_databases[0].database_id).toBe('d1-0');
    expect(renderedConfig().kv_namespaces[0].id).toBe('kv-0');
  });

  it('workers.dev のサブドメインが未登録なら、入力した名前で登録する', async () => {
    cloudflare.subdomain = undefined;

    await runSetup([], { answers: ['', 'y', 'bob'] });

    expect(renderedConfig().vars.ORIGIN).toBe('https://iori.bob.workers.dev');
  });

  it('--yes でサブドメインが未登録なら、ダッシュボードを案内して停止する', async () => {
    cloudflare.subdomain = undefined;

    await expect(runSetup(['--yes'])).rejects.toThrow('dash.cloudflare.com');
    expect(creations()).toEqual([]);
  });

  it('ログインしていなければ、wrangler login の後に続ける', async () => {
    let loggedIn = false;
    const run = (args: readonly string[], options?: WranglerOptions) => {
      if (args[0] === 'login') loggedIn = true;
      if (args[0] === 'whoami' && !loggedIn) return failed();
      return wrangler(args, options);
    };

    await runSetup([], { run });

    expect(deployed()).toBe(true);
  });

  it.each([['--unknown'], ['--name', 'Bad_Name'], ['--domain', 'https://example.com'], ['--ai-bot', '--no-ai-bot'], [
    '--time-zone',
    'Mars/Olympus',
  ]])(
    '不正な指定 %s は、Cloudflare に触らずに拒否する',
    async (...argv) => {
      await expect(runSetup(argv)).rejects.toThrow();
      expect(calls).toEqual([]);
    },
  );
});

describe('secretGenerators', () => {
  it('Worker が読める形式の鍵とコードを生成する', () => {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = secretGenerators.vapidKeys();
    expect(`${VAPID_PUBLIC_KEY}${VAPID_PRIVATE_KEY}`).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(VAPID_PRIVATE_KEY, 'base64url')).toHaveLength(32);
    const curve = createECDH('prime256v1');
    curve.setPrivateKey(Buffer.from(VAPID_PRIVATE_KEY, 'base64url'));
    expect(curve.getPublicKey().toString('base64url')).toBe(VAPID_PUBLIC_KEY);
    expect(decodeAesGcmKey(secretGenerators.credentialKey())).toHaveLength(32);
    expect(secretGenerators.inviteCode()).toMatch(/^[0-9a-f]{64}$/);
  });
});
