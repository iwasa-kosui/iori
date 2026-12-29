import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

type RunOptions = { cwd?: string; env?: Record<string, string | undefined>; capture?: boolean; logFile?: string };
type Run = (command: string, args: string[], options?: RunOptions) => { status: number; stdout: string };

type Cli = {
  parseCommand: (argv: string[]) => { name: string; args?: string[]; verbose?: boolean };
  runProcess: Run;
  main: (options: {
    argv: string[];
    env: Record<string, string | undefined>;
    root: string;
    repository?: string;
    run: Run;
    isPortInUse?: (port: number) => Promise<boolean>;
    nodeVersion?: string;
    log: (message: string) => void;
    error: (message: string) => void;
  }) => Promise<number>;
};

const cliUrl = new URL('../../../../bin/iori.mjs', import.meta.url).href;
const { main, parseCommand, runProcess } = await import(cliUrl) as Cli;

describe('parseCommand', () => {
  it.each(['deploy', 'update', 'invite', 'dev'])('%s を解釈する', (name) => {
    expect(parseCommand([name])).toMatchObject({ name, args: [], verbose: false });
  });

  it('deploy はオプションを引き継ぎ、--verbose は分けて扱う', () => {
    const argv = [
      'deploy',
      '--name',
      'my',
      '--domain=a.example.com',
      '--verbose',
      '--ai-bot',
      '--time-zone',
      'Asia/Tokyo',
      '--yes',
    ];

    expect(parseCommand(argv)).toMatchObject({
      args: ['--name', 'my', '--domain=a.example.com', '--ai-bot', '--time-zone', 'Asia/Tokyo', '--yes'],
      verbose: true,
    });
  });

  it.each([[[]], [['help']], [['--help']], [['-h']], [['deploy', '--help']]])('%j は使い方を表示する', (argv) => {
    expect(parseCommand(argv).name).toBe('help');
  });

  it.each([
    [['remove']],
    [['destroy', '--yes']],
    [['destroy', '--name', 'other']],
    [['--local']],
    [['deploy', '--new-invite']],
    [['deploy', '--ai-bot', '--no-ai-bot']],
    [[
      'dev',
      '--yes',
    ]],
    [['deploy', 'extra']],
  ])(
    '%j は未知の指定にする',
    (argv) => {
      expect(parseCommand(argv).name).toBe('unknown');
    },
  );
});

describe('main', () => {
  let directory: string;
  let calls: { command: string; args: string[]; options: RunOptions }[];
  let output: string[];
  let errors: string[];

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'iori-cli-test-'));
    calls = [];
    output = [];
    errors = [];
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  const packageJson = JSON.stringify({ version: '0.1.0', packageManager: 'pnpm@10.12.4+sha512.abc' });
  const home = () => join(directory, 'home');
  const source = () => join(home(), 'source');
  const settingsPath = () => join(home(), 'setup.json');

  const installedRoot = () => {
    const root = join(directory, 'installed');
    write(join(root, 'package.json'), packageJson);
    return root;
  };
  const checkoutRoot = () => {
    const root = join(directory, 'checkout');
    write(join(root, 'package.json'), packageJson);
    mkdirSync(join(root, '.git'), { recursive: true });
    return root;
  };

  const record: Run = (command, args, options = {}) => {
    calls.push({ command, args, options });
    if (command === 'git' && args[0] === 'clone') {
      const target = args.at(-1)!;
      mkdirSync(join(target, '.git'), { recursive: true });
      write(join(target, 'bin/iori.mjs'), '');
    }
    return { status: 0, stdout: '' };
  };

  const runCli = (argv: string[], overrides: Partial<Parameters<Cli['main']>[0]> = {}) =>
    main({
      argv,
      env: { LANG: 'ja_JP.UTF-8', IORI_HOME: home() },
      root: installedRoot(),
      run: record,
      isPortInUse: () => Promise.resolve(false),
      nodeVersion: '24.12.0',
      log: (message) => output.push(message),
      error: (message) => errors.push(message),
      ...overrides,
    });

  const delegated = () => calls.filter(({ command }) => command === 'node');
  const pnpmCalls = () => calls.filter(({ command }) => command === 'npx').map(({ args }) => args.slice(2).join(' '));

  it('未知のコマンドは、使い方を示して何も実行せず、0 以外で終了する', async () => {
    expect(await runCli(['remove'])).toBe(1);

    expect(errors.join('\n')).toContain('remove');
    expect(errors.join('\n')).toContain('npx github:iwasa-kosui/iori <コマンド>');
    expect(calls).toEqual([]);
  });

  it('--version は package.json の版を表示する', async () => {
    expect(await runCli(['--version'])).toBe(0);
    expect(output).toEqual(['0.1.0']);
  });

  it('古い Node では、何も実行せずに停止する', async () => {
    expect(await runCli(['deploy'], { nodeVersion: '18.20.0' })).toBe(1);
    expect(errors.join('\n')).toContain('18.20.0');
    expect(calls).toEqual([]);
  });

  it('npx から実行すると、ソースを取得し、設定の場所をソースの外にして任せる', async () => {
    expect(await runCli(['deploy', '--yes', '--verbose'])).toBe(0);

    expect(calls.find(({ args }) => args[0] === 'clone')?.args).toEqual(
      ['clone', '--quiet', '--depth', '1', 'https://github.com/iwasa-kosui/iori.git', source()],
    );
    expect(delegated()[0].args).toEqual([join(source(), 'bin/iori.mjs'), 'deploy', '--yes', '--verbose']);
    expect(delegated()[0].options.env?.IORI_SETTINGS_PATH).toBe(settingsPath());
    expect(settingsPath().startsWith(source())).toBe(false);
  });

  it('デプロイに成功した後の deploy は、取得済みのソースを更新しない', async () => {
    await runCli(['deploy']);
    write(settingsPath(), '{"deployed":true}');
    calls = [];

    await runCli(['deploy']);

    expect(calls.map(({ command }) => command)).toEqual(['node']);
  });

  it('git が無ければ、導入先を示して停止する', async () => {
    expect(await runCli(['deploy'], { run: () => ({ status: 1, stdout: '' }) })).toBe(1);
    expect(errors.join('\n')).toContain('git-scm.com');
  });

  it('セットアップ前の invite は、deploy を案内して終了する', async () => {
    expect(await runCli(['invite'])).toBe(1);

    expect(errors.join('\n')).toContain('iori deploy');
    expect(calls).toEqual([]);
  });

  it('clone の中では、その作業ツリーをそのまま使い、設定の場所を変えない', async () => {
    const root = checkoutRoot();

    expect(await runCli(['deploy', '--yes'], { root })).toBe(0);

    expect(calls.map(({ command }) => command)).not.toContain('git');
    expect(calls.every(({ options }) => options.cwd?.startsWith(root))).toBe(true);
    expect(calls.every(({ options }) => options.env?.IORI_SETTINGS_PATH === undefined)).toBe(true);
    expect(calls.every(({ args }) => args[1] === 'pnpm@10.12.4')).toBe(true);
    expect(pnpmCalls()).toEqual([
      'install --frozen-lockfile --config.confirmModulesPurge=false',
      '--filter @iwasa-kosui/result run build',
      '--filter @iwasa-kosui/iori-plugin-api run build',
      '--filter @iwasa-kosui/iori run build:client',
      'exec node scripts/setup.ts --yes',
    ]);
  });

  it('node_modules を作り直す確認が出る状態でも、依存を導入してからビルドする', async () => {
    let installed = false;
    const run: Run = (command, args, options) => {
      record(command, args, options);
      // pnpm 10.12.4 は入力が閉じていると、確認を表示しただけで終了コード 0 を返す。
      if (args.includes('install')) installed = args.includes('--config.confirmModulesPurge=false');
      return { status: args.includes('build') && !installed ? 1 : 0, stdout: '' };
    };

    expect(await runCli(['deploy'], { root: checkoutRoot(), run })).toBe(0);
  });

  it('setup.ts の入出力は端末につないだままにする', async () => {
    await runCli(['deploy'], { root: checkoutRoot() });

    const last = calls.at(-1)!;
    expect(last.args).toContain('scripts/setup.ts');
    expect(last.options.logFile).toBeUndefined();
    expect(last.options.capture).toBeUndefined();
  });

  it('invite は招待コードの再発行だけを行い、クライアントのビルドも配備もしない', async () => {
    expect(await runCli(['invite'], { root: checkoutRoot() })).toBe(0);

    expect(pnpmCalls().join('\n')).not.toContain('build:client');
    expect(pnpmCalls().join('\n')).not.toContain('deploy');
    expect(pnpmCalls().at(-1)).toBe('exec node scripts/setup.ts --new-invite');
  });

  it('destroy はクライアントをビルドせず、--confirm を setup.ts に渡す', async () => {
    expect(await runCli(['destroy', '--confirm', 'iori'], { root: checkoutRoot() })).toBe(0);

    expect(pnpmCalls().join('\n')).not.toContain('build:client');
    expect(pnpmCalls().at(-1)).toBe('exec node scripts/setup.ts --destroy --confirm iori');
  });

  it('destroy --cancel を setup.ts に渡す', async () => {
    expect(await runCli(['destroy', '--cancel'], { root: checkoutRoot() })).toBe(0);

    expect(pnpmCalls().at(-1)).toBe('exec node scripts/setup.ts --destroy --cancel');
  });

  it('setup.json が無い destroy は、何も実行せずに停止する', async () => {
    expect(await runCli(['destroy'])).toBe(1);

    expect(errors.join('\n')).toContain('削除の対象がありません');
    expect(calls).toEqual([]);
  });

  it('destroy に対応したソースは、更新せずに使う', async () => {
    write(join(source(), '.git/HEAD'), '');
    write(join(source(), 'bin/iori.mjs'), '');
    write(join(source(), 'apps/iori/scripts/destroy.ts'), '');
    write(settingsPath(), '{}');

    expect(await runCli(['destroy'])).toBe(0);

    expect(calls.map(({ command }) => command)).toEqual(['node']);
    expect(delegated()[0].args).toEqual([join(source(), 'bin/iori.mjs'), 'destroy']);
    expect(delegated()[0].options.env?.IORI_SETTINGS_PATH).toBe(settingsPath());
  });

  it('dev は migration の確認を省き、wrangler dev を起動する', async () => {
    await runCli(['dev'], { root: checkoutRoot() });

    expect(calls.find(({ args }) => args.includes('d1:migrate:local'))?.options.env?.CI).toBe('true');
    expect(pnpmCalls().at(-1)).toBe('exec wrangler dev --config workers/iori/wrangler.local.jsonc');
    expect(output.join('\n')).toContain('local-dev-owner-invite-code');
  });

  it('dev は 8787 が使用中なら、依存を導入する前に停止する', async () => {
    expect(await runCli(['dev'], { root: checkoutRoot(), isPortInUse: () => Promise.resolve(true) })).toBe(1);
    expect(errors.join('\n')).toContain('8787');
    expect(calls).toEqual([]);
  });

  it('clone の中の update は、git pull を案内して何もしない', async () => {
    expect(await runCli(['update'], { root: checkoutRoot() })).toBe(1);
    expect(errors.join('\n')).toContain('git pull');
    expect(calls).toEqual([]);
  });

  it('ビルドに失敗したら、ログの末尾と場所を表示して停止する', async () => {
    const run: Run = (command, args, options = {}) => {
      record(command, args, options);
      if (!args.includes('build')) return { status: 0, stdout: '' };
      writeFileSync(options.logFile!, 'first line\nTS2322: broken\n');
      return { status: 1, stdout: '' };
    };

    expect(await runCli(['deploy'], { root: checkoutRoot(), run })).toBe(1);

    const logFile = calls.at(-1)!.options.logFile!;
    expect(errors.join('\n')).toContain('TS2322: broken');
    expect(errors.join('\n')).toContain(logFile);
    expect(pnpmCalls().join('\n')).not.toContain('setup.ts');
    rmSync(dirname(logFile), { recursive: true, force: true });
  });

  describe('update', () => {
    const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    const remote = () => join(directory, 'remote');
    const git = (cwd: string, ...args: string[]) => {
      const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.com'];
      const result = runProcess('git', [...identity, ...args], { cwd, env: gitEnv, capture: true });
      expect(result.status).toBe(0);
      return result.stdout.trim();
    };
    const commit = (cwd: string, file: string, content: string) => {
      write(join(cwd, file), content);
      git(cwd, 'add', '.');
      git(cwd, 'commit', '-m', file);
    };
    const run: Run = (command, args, options) => {
      if (command !== 'git') return record(command, args, options);
      return runProcess(command, args, { ...options, env: gitEnv, capture: true });
    };
    const update = (argv = ['update']) => runCli(argv, { run, repository: `file://${remote()}` });

    beforeEach(async () => {
      mkdirSync(remote(), { recursive: true });
      git(remote(), 'init', '--initial-branch=main');
      commit(remote(), 'bin/iori.mjs', '');
      commit(remote(), 'app.txt', 'v1\n');
      expect(await update(['deploy'])).toBe(0);
      write(settingsPath(), '{}');
      commit(remote(), 'app.txt', 'v2\n');
      commit(remote(), 'app.txt', 'v3\n');
      calls = [];
    });

    const appText = () => readFileSync(join(source(), 'app.txt'), 'utf8');

    it('浅い clone を最新の main に進めて、deploy に任せる', async () => {
      expect(git(source(), 'rev-parse', '--is-shallow-repository')).toBe('true');

      expect(await update()).toBe(0);

      expect(appText()).toBe('v3\n');
      expect(delegated()[0].args).toEqual([join(source(), 'bin/iori.mjs'), 'deploy']);
      expect(delegated()[0].options.env?.IORI_SETTINGS_PATH).toBe(settingsPath());
    });

    it.each([
      ['ファイルを書き換えた', () => write(join(source(), 'app.txt'), 'mine\n'), 'app.txt', 'mine\n'],
      ['ファイルを足した', () => write(join(source(), 'note.txt'), 'mine\n'), 'note.txt', 'mine\n'],
      ['コミットした', () => commit(source(), 'app.txt', 'mine\n'), 'app.txt', 'mine\n'],
    ])('利用者が%sソースは、上書きせずに停止する', async (_case, arrange, file, content) => {
      arrange();

      expect(await update()).toBe(1);

      expect(readFileSync(join(source(), file), 'utf8')).toBe(content);
      expect(errors.join('\n')).toContain(source());
      expect(errors.join('\n')).toContain('ローカルのデータも消えます');
      expect(delegated()).toEqual([]);

      await runCli(['update'], { run, env: { LANG: 'en_US.UTF-8', IORI_HOME: home() } });
      expect(errors.join('\n')).toContain('removes the local data');
    });

    it.each([
      ['設定が無い', () => rmSync(settingsPath())],
      ['デプロイに成功していない', () => write(settingsPath(), '{}')],
    ])('%sとき、deploy と dev は最新のソースに進めてから任せる', async (_case, arrange) => {
      arrange();

      for (const [name, version] of [['deploy', 'v3\n'], ['dev', 'v4\n']]) {
        if (name === 'dev') commit(remote(), 'app.txt', version);
        calls = [];

        expect(await update([name])).toBe(0);

        expect(appText()).toBe(version);
        expect(delegated()[0].args).toEqual([join(source(), 'bin/iori.mjs'), name]);
      }
    });

    it.each([
      ['取得元に接続できない', () => rmSync(remote(), { recursive: true, force: true }), 'v1\n'],
      ['利用者がソースを変更した', () => write(join(source(), 'app.txt'), 'mine\n'), 'mine\n'],
      ['利用者がコミットした', () => commit(source(), 'app.txt', 'mine\n'), 'mine\n'],
    ])('デプロイ前に%sとき、dev は既存のソースで続け、deploy は停止する', async (_case, arrange, content) => {
      arrange();

      expect(await update(['dev'])).toBe(0);
      expect(delegated()).toHaveLength(1);
      calls = [];
      errors = [];

      expect(await update(['deploy'])).toBe(1);
      expect(errors.join('\n')).toContain('ソース');
      expect(delegated()).toEqual([]);
      expect(appText()).toBe(content);
    });

    it('destroy に対応していないソースは、更新してから任せる', async () => {
      write(settingsPath(), '{"deployed":true}');

      expect(await update(['destroy'])).toBe(0);

      expect(appText()).toBe('v3\n');
      expect(delegated()[0].args).toEqual([join(source(), 'bin/iori.mjs'), 'destroy']);
    });

    it('設定が無い update は、ソースを更新してから deploy を案内する', async () => {
      rmSync(settingsPath());

      expect(await update()).toBe(1);

      expect(appText()).toBe('v3\n');
      expect(errors.join('\n')).toContain('iori deploy');
      expect(delegated()).toEqual([]);
    });

    it('ソースを消しても設定は残り、取得し直す', async () => {
      rmSync(source(), { recursive: true, force: true });

      expect(await update()).toBe(0);

      expect(existsSync(settingsPath())).toBe(true);
      expect(appText()).toBe('v3\n');
    });
  });
});
