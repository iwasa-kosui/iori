#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const REPOSITORY = 'https://github.com/iwasa-kosui/iori.git';
const COMMAND = 'npx github:iwasa-kosui/iori';
// アプリの実行には pnpm が Node 24 を使うので、ここは CLI と pnpm が動く版でよい。
const MINIMUM_NODE_MAJOR = 20;
const DEV_PORT = 8787;
const LOG_TAIL_LINES = 40;

const DEPLOY_OPTIONS = {
  name: { type: 'string' },
  domain: { type: 'string' },
  'workers-dev': { type: 'boolean' },
  'time-zone': { type: 'string' },
  'ai-bot': { type: 'boolean' },
  'no-ai-bot': { type: 'boolean' },
  yes: { type: 'boolean' },
};

const DESTROY_OPTIONS = {
  confirm: { type: 'string' },
  cancel: { type: 'boolean' },
};

const ja = {
  usage: `使い方: ${COMMAND} <コマンド> [オプション]

  deploy    Cloudflare に iori をデプロイします (再実行できます)
  update    最新のソースを取得して、保存済みの設定でデプロイします
  invite    管理者の招待 URL を再発行します
  dev       手元の環境で起動します
  destroy   Cloudflare に作成した iori を削除します
  help      この使い方を表示します

deploy のオプション
  --name <名前>     Worker の名前 (既定は iori)
  --domain <ホスト> workers.dev の代わりに独自ドメインで公開します
  --workers-dev     独自ドメインの指定を取り消します (初回のデプロイが成功する前だけ)
  --time-zone <名前> 既定のタイムゾーンを IANA の名前で指定します
  --ai-bot          AI bot を有効にします
  --no-ai-bot       AI bot を無効にします
  --yes             確認を省略します

destroy のオプション
  --confirm <名前>  入力の代わりに iori の名前を指定します
  --cancel          途中の削除を取り消します

共通のオプション
  --verbose         依存の導入とビルドのログをすべて表示します
  --version         版を表示します

ソースと設定は ~/.iori に保存します。環境変数 IORI_HOME で変更できます。`,
  unknown: (detail) => `指定が正しくありません: ${detail}`,
  oldNode: (version) =>
    `Node.js ${version} は使えません。https://nodejs.org/ から Node.js 24 を導入して、再実行してください。`,
  noGit: 'git が見つかりません。https://git-scm.com/downloads から導入して、再実行してください。',
  nothingToDestroy: (path) =>
    `削除の対象がありません (${path} がありません)。CLI は setup.json に記録した iori だけを削除します。`,
  notSetUp: (path) =>
    `セットアップされていません (${path} がありません)。初めて使う場合は ${COMMAND} deploy を実行してください。別の端末で作成した iori を使う場合は、その端末の setup.json を ${path} にコピーしてください。`,
  cloning: (directory) => `ソースを ${directory} に取得しています`,
  usingSource: (directory) => `${directory} のソースを使います。最新にするには update を実行してください。`,
  updating: 'ソースを更新しています',
  brokenSource: (directory) =>
    `${directory} を iori のソースとして使えません。このディレクトリを別の場所に移してから、再実行してください。`,
  cloneFailed: 'ソースを取得できませんでした。表示されたエラーを解消してから、再実行してください。',
  fetchFailed: '最新のソースを取得できませんでした。表示されたエラーを解消してから、再実行してください。',
  keepingSource: '既存のソースで続けます。',
  modified: (directory) =>
    `${directory} のソースが変更されているので、上書きしません。git -C "${directory}" status で変更を確認してください。変更が不要なら、このディレクトリを削除してから再実行してください。削除すると ${COMMAND} dev で作ったローカルのデータも消えます。`,
  pullYourself:
    'この作業ツリーは自動で更新しません。git pull を実行してから、node bin/iori.mjs deploy を実行してください。',
  portInUse: `ポート ${DEV_PORT} は使用中です。使用しているプロセスを終了してから、再実行してください。`,
  installing: '依存を導入しています',
  building: 'ビルドしています',
  migrating: 'ローカルのデータベースを準備しています',
  stepFailed: (tail, path) => `失敗しました。ログの末尾は次のとおりです。\n\n${tail}\n\nログの全体: ${path}`,
  stepFailedVerbose: '失敗しました。表示されたエラーを解消してから、再実行してください。',
  devUrl: `
起動したら、次の URL を開いてください: http://localhost:${DEV_PORT}/sign-up?invite=local-dev-owner-invite-code
手元の環境では、Bluesky 連携と Fediverse への配送は動きません。
`,
};

const en = {
  usage: `Usage: ${COMMAND} <command> [options]

  deploy    Deploy iori to Cloudflare (safe to run again)
  update    Fetch the latest source and deploy with the saved settings
  invite    Issue a new administrator invite URL
  dev       Run on this machine
  destroy   Delete the iori created on Cloudflare
  help      Show this help

Options for deploy
  --name <name>     Worker name (default: iori)
  --domain <host>   Publish on a custom domain instead of workers.dev
  --workers-dev     Drop the custom domain (only before the first successful deployment)
  --time-zone <name> Set the default time zone (IANA name)
  --ai-bot          Enable the AI bot
  --no-ai-bot       Disable the AI bot
  --yes             Skip the confirmation

Options for destroy
  --confirm <name>  Give the iori name instead of typing it
  --cancel          Cancel an unfinished removal

Common options
  --verbose         Show the whole install and build logs
  --version         Show the version

The source and settings are stored in ~/.iori. Set IORI_HOME to change it.`,
  unknown: (detail) => `Invalid arguments: ${detail}`,
  oldNode: (version) =>
    `Node.js ${version} is not supported. Install Node.js 24 from https://nodejs.org/ and run this again.`,
  noGit: 'git was not found. Install it from https://git-scm.com/downloads and run this again.',
  nothingToDestroy: (path) =>
    `There is nothing to remove (${path} does not exist). The CLI only removes the iori recorded in setup.json.`,
  notSetUp: (path) =>
    `Not set up yet (${path} does not exist). If this is your first time, run ${COMMAND} deploy. To use an iori created on another machine, copy its setup.json to ${path}.`,
  cloning: (directory) => `Fetching the source into ${directory}`,
  usingSource: (directory) => `Using the source in ${directory}. Run update to get the latest one.`,
  updating: 'Updating the source',
  brokenSource: (directory) =>
    `${directory} cannot be used as the iori source. Move it somewhere else, then run this again.`,
  cloneFailed: 'Could not fetch the source. Fix the error shown above, then run this again.',
  fetchFailed: 'Could not fetch the latest source. Fix the error shown above, then run this again.',
  keepingSource: 'Continuing with the existing source.',
  modified: (directory) =>
    `The source in ${directory} has been changed, so nothing was overwritten. Check the changes with git -C "${directory}" status. If you do not need them, delete the directory and run this again. Deleting it also removes the local data created by ${COMMAND} dev.`,
  pullYourself: 'This working tree is not updated automatically. Run git pull, then node bin/iori.mjs deploy.',
  portInUse: `Port ${DEV_PORT} is in use. Stop the process that uses it and run this again.`,
  installing: 'Installing dependencies',
  building: 'Building',
  migrating: 'Preparing the local database',
  stepFailed: (tail, path) => `Failed. The end of the log:\n\n${tail}\n\nFull log: ${path}`,
  stepFailedVerbose: 'Failed. Fix the error shown above, then run this again.',
  devUrl: `
Once the server is up, open: http://localhost:${DEV_PORT}/sign-up?invite=local-dev-owner-invite-code
Bluesky and Fediverse delivery do not work on a local machine.
`,
};

const messagesFor = (env) => (env.LC_ALL || env.LANG || '').startsWith('ja') ? ja : en;

export const parseCommand = (argv) => {
  const verbose = argv.includes('--verbose');
  const [name = 'help', ...args] = argv.filter((argument) => argument !== '--verbose');
  if (['help', '--help', '-h'].includes(name)) return { name: 'help' };
  if (name === '--version') return { name: 'version' };
  if (!['deploy', 'update', 'invite', 'dev', 'destroy'].includes(name)) return { name: 'unknown', detail: name };
  if (args.includes('--help') || args.includes('-h')) return { name: 'help' };
  try {
    const options = name === 'deploy' ? DEPLOY_OPTIONS : name === 'destroy' ? DESTROY_OPTIONS : {};
    const { values } = parseArgs({ args, options });
    if (values['ai-bot'] && values['no-ai-bot']) return { name: 'unknown', detail: '--ai-bot --no-ai-bot' };
  } catch (error) {
    return { name: 'unknown', detail: error.message };
  }
  return { name, args, verbose };
};

const npxCli = (env) =>
  [
    env.npm_execpath && join(dirname(env.npm_execpath), 'npx-cli.js'),
    join(dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js'),
    join(dirname(process.execPath), '../lib/node_modules/npm/bin/npx-cli.js'),
  ].find((path) => path && existsSync(path));

const executableFor = (command, env) => {
  if (command === 'node') return [process.execPath, []];
  // Windows の npx.cmd は shell なしで起動できないので、npx の本体を node で実行する。
  const script = command === 'npx' ? npxCli(env) : undefined;
  return script === undefined ? [command, []] : [process.execPath, [script]];
};

export const runProcess = (command, args, { cwd, env = process.env, capture = false, logFile } = {}) => {
  const [file, prefix] = executableFor(command, env);
  const log = logFile === undefined ? undefined : openSync(logFile, 'a');
  try {
    const result = spawnSync(file, [...prefix, ...args], {
      cwd,
      env,
      encoding: 'utf8',
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : log === undefined ? 'inherit' : ['ignore', log, log],
    });
    return { status: result.status ?? 1, stdout: result.stdout ?? '' };
  } finally {
    if (log !== undefined) closeSync(log);
  }
};

const isPortListening = (port) =>
  new Promise((done) => {
    const socket = connect(port, 'localhost')
      .on('connect', () => {
        socket.end();
        done(true);
      })
      .on('error', () => done(false));
  });

const readPackage = (root) => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const runInCheckout = async ({ command, root, env, run, isPortInUse, log, error, t }) => {
  if (command.name === 'update') {
    error(t.pullYourself);
    return 1;
  }
  if (command.name === 'dev' && await isPortInUse(DEV_PORT)) {
    error(t.portInUse);
    return 1;
  }

  const app = join(root, 'apps/iori');
  const pnpmPackage = readPackage(root).packageManager.split('+')[0];
  const pnpm = (args, options = {}) =>
    run('npx', ['--yes', pnpmPackage, ...args], { cwd: root, env, ...options }).status;
  let logDirectory;
  const quietly = (args, options = {}) => {
    if (command.verbose) {
      const status = pnpm(args, options);
      if (status !== 0) error(t.stepFailedVerbose);
      return status === 0;
    }
    logDirectory ??= mkdtempSync(join(tmpdir(), 'iori-'));
    const logFile = join(logDirectory, 'build.log');
    if (pnpm(args, { ...options, logFile }) === 0) return true;
    const tail = existsSync(logFile)
      ? readFileSync(logFile, 'utf8').trimEnd().split('\n').slice(-LOG_TAIL_LINES).join('\n')
      : '';
    error(t.stepFailed(tail, logFile));
    return false;
  };
  const discardLog = () => {
    if (logDirectory !== undefined) rmSync(logDirectory, { recursive: true, force: true });
  };

  log(t.installing);
  // quietly は入力を閉じるので、node_modules を作り直す確認が出ると pnpm は何も導入せずに終了コード 0 で終わる。
  if (!quietly(['install', '--frozen-lockfile', '--config.confirmModulesPurge=false'])) return 1;
  log(t.building);
  if (!quietly(['--filter', '@iwasa-kosui/result', 'run', 'build'])) return 1;
  if (!quietly(['--filter', '@iwasa-kosui/iori-plugin-api', 'run', 'build'])) return 1;
  const needsClient = command.name === 'deploy' || command.name === 'dev';
  if (needsClient && !quietly(['--filter', '@iwasa-kosui/iori', 'run', 'build:client'])) return 1;

  if (command.name === 'dev') {
    log(t.migrating);
    // CI=true で migration の適用の確認を省略する。
    if (!quietly(['run', 'd1:migrate:local'], { cwd: app, env: { ...env, CI: 'true' } })) return 1;
    discardLog();
    log(t.devUrl);
    return pnpm(['exec', 'wrangler', 'dev', '--config', 'workers/iori/wrangler.local.jsonc'], { cwd: app });
  }

  discardLog();
  const flags = { invite: ['--new-invite'], destroy: ['--destroy'] };
  const args = [...(flags[command.name] ?? []), ...command.args];
  // wrangler は出力が端末でないと確認を省くので、ここの入出力はつなぎ替えない。
  return pnpm(['exec', 'node', 'scripts/setup.ts', ...args], { cwd: app });
};

const hasDeployed = (settingsPath) => {
  try {
    return JSON.parse(readFileSync(settingsPath, 'utf8')).deployed === true;
  } catch {
    return false;
  }
};

const updateSource = ({ source, git, t }) => {
  const inSource = (args, options) => git(args, { cwd: source, ...options });
  const output = (args) => inSource(args, { capture: true }).stdout.trim();
  if (git(['--version'], { capture: true }).status !== 0) return t.noGit;
  if (output(['symbolic-ref', '--short', '-q', 'HEAD']) !== 'main' || output(['status', '--porcelain']) !== '') {
    return t.modified(source);
  }
  // --depth を付けると履歴がつながらず、fast-forward できなくなる。
  if (inSource(['fetch', '--quiet', 'origin', 'main']).status !== 0) return t.fetchFailed;
  const merged = inSource(['merge', '--ff-only', '--quiet', 'FETCH_HEAD']).status === 0;
  // 利用者のコミットがあると merge は何もせず成功するので、取得した版と一致するかを確かめる。
  if (!merged || output(['rev-parse', 'HEAD']) !== output(['rev-parse', 'FETCH_HEAD'])) return t.modified(source);
  return undefined;
};

const needsUpdate = (name, source, settingsPath) => {
  if (name === 'update') return true;
  // destroy に対応する前に取得したソースは、更新しないと削除できない。
  if (name === 'destroy') return !existsSync(join(source, 'apps/iori/scripts/destroy.ts'));
  return name !== 'invite' && !hasDeployed(settingsPath);
};

const prepareSource = ({ command, home, repository, env, run, log, error, t }) => {
  const source = join(home, 'source');
  const gitEnv = { ...env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined };
  const git = (args, options = {}) => run('git', args, { env: gitEnv, ...options });
  if (!existsSync(join(source, '.git'))) {
    if (existsSync(source) && readdirSync(source).length > 0) {
      error(t.brokenSource(source));
      return undefined;
    }
    if (git(['--version'], { capture: true }).status !== 0) {
      error(t.noGit);
      return undefined;
    }
    mkdirSync(home, { recursive: true });
    log(t.cloning(source));
    if (git(['clone', '--quiet', '--depth', '1', repository, source]).status !== 0) {
      error(t.cloneFailed);
      return undefined;
    }
  } else if (needsUpdate(command.name, source, join(home, 'setup.json'))) {
    log(t.updating);
    const failure = updateSource({ source, git, t });
    if (failure !== undefined) {
      error(failure);
      if (command.name !== 'dev') return undefined;
      log(t.keepingSource);
    }
  } else {
    log(t.usingSource(source));
  }

  if (!existsSync(join(source, 'bin/iori.mjs'))) {
    error(t.brokenSource(source));
    return undefined;
  }
  return source;
};

export const main = async ({
  argv = process.argv.slice(2),
  env = process.env,
  root = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  repository = REPOSITORY,
  run = runProcess,
  isPortInUse = isPortListening,
  nodeVersion = process.versions.node,
  log = (message) => console.log(message),
  error = (message) => console.error(message),
} = {}) => {
  const t = messagesFor(env);
  const command = parseCommand(argv);
  if (command.name === 'help') {
    log(t.usage);
    return 0;
  }
  if (command.name === 'version') {
    log(readPackage(root).version);
    return 0;
  }
  if (command.name === 'unknown') {
    error(`${t.unknown(command.detail)}\n\n${t.usage}`);
    return 1;
  }
  if (Number(nodeVersion.split('.')[0]) < MINIMUM_NODE_MAJOR) {
    error(t.oldNode(nodeVersion));
    return 1;
  }

  if (existsSync(join(root, '.git'))) {
    return runInCheckout({ command, root, env, run, isPortInUse, log, error, t });
  }

  const home = resolve(env.IORI_HOME || join(homedir(), '.iori'));
  const settingsPath = join(home, 'setup.json');
  if (command.name === 'destroy' && !existsSync(settingsPath)) {
    error(t.nothingToDestroy(settingsPath));
    return 1;
  }
  if (command.name === 'invite' && !existsSync(settingsPath)) {
    error(t.notSetUp(settingsPath));
    return 1;
  }
  const source = prepareSource({ command, home, repository, env, run, log, error, t });
  if (source === undefined) return 1;
  if (command.name === 'update' && !existsSync(settingsPath)) {
    error(t.notSetUp(settingsPath));
    return 1;
  }
  // CLI とソースの版がずれないように、実際の処理は取得したソースの CLI に任せる。
  const delegated = [
    join(source, 'bin/iori.mjs'),
    command.name === 'update' ? 'deploy' : command.name,
    ...command.args,
    ...(command.verbose ? ['--verbose'] : []),
  ];
  return run('node', delegated, { cwd: source, env: { ...env, IORI_SETTINGS_PATH: settingsPath } }).status;
};

// npx は bin をシンボリックリンクから起動するので、実体のパスで比べる。
const isMain = process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
