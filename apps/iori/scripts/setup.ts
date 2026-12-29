import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';

import type { RunWrangler, WranglerOptions, WranglerResult } from './deploy.ts';
import { checkR2Bucket, deploy, isHttpsUrl, isQueueInfoFor, isTimeZone, runWrangler, templatePath } from './deploy.ts';
import { destroy } from './destroy.ts';
import { stripJsonc } from './worker-config-file.ts';

type SetupFetch = (
  url: string,
  init: { headers: Record<string, string>; method?: string; body?: string; signal?: AbortSignal },
) => Promise<{ status: number; json: () => Promise<unknown>; headers?: { get: (name: string) => string | null } }>;

export type SecretGenerators = {
  inviteCode: () => string;
  vapidKeys: () => { VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string };
  credentialKey: () => string;
};

export const secretGenerators: SecretGenerators = {
  inviteCode: () => randomBytes(32).toString('hex'),
  vapidKeys: () => {
    const jwk = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
    const bytes = (value: string | undefined) => Buffer.from(value ?? '', 'base64url');
    return {
      VAPID_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), bytes(jwk.x), bytes(jwk.y)]).toString('base64url'),
      VAPID_PRIVATE_KEY: bytes(jwk.d).toString('base64url'),
    };
  },
  credentialKey: () => randomBytes(32).toString('base64'),
};

type Settings = {
  accountId: string;
  name: string;
  origin: string;
  timeZone: string;
  aiBot: boolean;
  deployed?: boolean;
  interestFeedUrl?: string;
  previousDomains?: string[];
  destroying?: boolean;
};

type Account = { id: string; name: string };

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultSettingsPath = join(appRoot, 'workers/iori/.generated/setup.json');
const defaultAccountConfigPath = join(appRoot, 'workers/iori/.generated/wrangler.account.json');

const API = 'https://api.cloudflare.com/client/v4';
const DEFAULT_NAME = 'iori';
// R2 のバケット名の上限 63 文字から、最も長い接尾辞 -event-archive を引いた長さ。
const NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,47}[a-z0-9])?$/;
const HOST_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;
const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const R2_NOT_ENABLED = 10042;
const SUBDOMAIN_NOT_REGISTERED = 10007;
const WORKER_NOT_FOUND = /code: 100(07|90)\b/;
const MAX_ANSWERS = 3;
const READY_ATTEMPTS = 24;
const READY_INTERVAL_MS = 5_000;

const resourceNames = (name: string) => ({
  database: `${name}-db`,
  kv: `${name}-kv`,
  uploads: `${name}-uploads`,
  archive: `${name}-event-archive`,
  queue: `${name}-queue`,
  deadLetterQueue: `${name}-dlq`,
});

const ja = {
  badOption: (detail: string) =>
    `オプションが正しくありません: ${detail}\nnpx github:iwasa-kosui/iori help で使い方を確認してください。`,
  nothingToDestroy: (path: string) =>
    `削除の対象がありません (${path} がありません)。CLI は setup.json に記録した iori だけを削除します。`,
  confirmMismatch: '名前が一致しないので、何も削除していません。',
  destroyInProgress:
    'iori の削除が途中です。削除を終えるには npx github:iwasa-kosui/iori destroy を再実行してください。削除を取り消して使い続けるには npx github:iwasa-kosui/iori destroy --cancel を実行してください。',
  badName: (name: string) =>
    `名前 "${name}" は使えません。英小文字、数字、ハイフンで 49 文字以内にし、先頭と末尾は英数字にしてください。`,
  badDomain: (host: string) =>
    `"${host}" は独自ドメインのホスト名として使えません。iori.example.com の形式で指定してください。`,
  brokenSettings: (path: string) => `${path} を読み取れません。内容を修復してから、再実行してください。`,
  login: 'Cloudflare にログインします。ブラウザで許可してください。',
  loginFailed: 'Cloudflare にログインできませんでした。表示されたエラーを解消してから、再実行してください。',
  apiKeyUnsupported:
    'CLOUDFLARE_API_KEY と CLOUDFLARE_EMAIL の認証には対応していません。2つを unset して wrangler login を使うか、CLOUDFLARE_API_TOKEN を設定してください。',
  noAccount: 'Cloudflare のアカウントが見つかりません。ログインしたユーザーの権限を確認してください。',
  accountList: (accounts: readonly Account[]) =>
    ['複数のアカウントがあります。', ...accounts.map((a, i) => `  ${i + 1}) ${a.name} (${a.id})`)].join('\n'),
  askAccount: '作成先の番号: ',
  accountNotChosen:
    '作成先のアカウントを決められません。CLOUDFLARE_ACCOUNT_ID にアカウント ID を設定して、再実行してください。',
  accountChanged: (saved: string) =>
    `前回のアカウント (${saved}) と異なるため停止します。同じアカウントでログインし直すか、CLOUDFLARE_ACCOUNT_ID を合わせてください。`,
  nameChanged: (saved: string) => `前回の名前は "${saved}" です。--name を外すか、同じ名前を指定してください。`,
  nameChangedBeforeDeploy: (saved: string, path: string) =>
    `前回の名前は "${saved}" です。名前を変えてやり直すには ${path} を削除してから再実行してください。"${saved}" の名前で作成済みのリソースが不要なら、ダッシュボードで削除してください。`,
  badTimeZone: (value: string) =>
    `"${value}" はタイムゾーンとして使えません。Asia/Tokyo のような IANA の名前を指定してください。`,
  originChanged: (saved: string) =>
    `公開 URL は ${saved} から変更できません。変更するとフォロー関係とパスキーが壊れます。--domain と --workers-dev を外して再実行してください。`,
  domainNeedsTerminal:
    '独自ドメインを初めて割り当てるので停止します。端末でない場合、wrangler は既存の DNS レコードや別の Worker のドメインを確認せずに上書きします。出力のパイプやリダイレクトを外し、端末で直接実行してください。',
  previousDomain: (host: string, name: string) =>
    `前のドメイン ${host} が割り当て済みなら、ダッシュボードの Workers & Pages → ${name} → 設定のドメインから削除してください。`,
  badFeedUrl: 'IORI_INTEREST_FEED_URL には https の URL を指定してください。',
  notDeployed: 'デプロイがまだ完了していません。先に npx github:iwasa-kosui/iori deploy を実行してください。',
  notReleased:
    'データベースの更新は適用済みですが、新しい版はデプロイされていません。wrangler の確認で「いいえ」を選んだ場合は、内容を確かめてから再実行してください。',
  notInteractive:
    '対話できない端末なので、質問できません。--yes と必要なオプション (--name、--domain) を指定してください。',
  askName: `Worker の名前 [${DEFAULT_NAME}]: `,
  notice: (account: string, name: string, timeZone: string) => {
    const r = resourceNames(name);
    return [
      '',
      '始める前に、次の2つが必要です。',
      '  - Workers Paid プラン (月額5ドルから)。定期実行の本数とパスワード検証の CPU 時間が Free プランの上限を超えます。',
      '  - R2 の有効化 (Cloudflare のダッシュボードで行います)。',
      '',
      `アカウント ${account} に、次のリソースを作成します。`,
      `  Worker: ${name}`,
      `  D1: ${r.database}`,
      `  KV: ${r.kv}`,
      `  R2: ${r.uploads}, ${r.archive}`,
      `  Queue: ${r.queue}, ${r.deadLetterQueue}`,
      '',
      `既定のタイムゾーン: ${timeZone} (変更は --time-zone <IANA 名>)`,
      '',
    ].join('\n');
  },
  confirm: '続行しますか? [y/N]: ',
  aborted: '中止しました。何も作成していません。',
  subdomainLookupFailed: (status: number) =>
    `workers.dev のサブドメインを取得できません (HTTP ${status})。時間を置いて再実行してください。`,
  subdomainExplain:
    'workers.dev のサブドメインが未登録です。この名前はアカウント内のすべての Worker で共有され、URL は https://<Worker の名前>.<サブドメイン>.workers.dev になります。',
  askSubdomain: '登録するサブドメイン: ',
  subdomainInvalid: '英小文字、数字、ハイフンで入力してください。',
  subdomainRejected: (detail: string) => `登録できませんでした: ${detail}`,
  subdomainRequired:
    'workers.dev のサブドメインが必要です。https://dash.cloudflare.com/ の Workers & Pages で登録してから、再実行してください。',
  workerExists: (name: string, path: string) =>
    `Worker "${name}" は既に存在するので、上書きせずに停止します。--name で別の名前を指定してください。別の端末で作成した iori を更新するときは、その端末の setup.json を ${path} にコピーしてから、再実行してください。`,
  resourceExists: (target: string) =>
    `${target} は既に存在するので、何も作らずに停止します。--name で別の名前を指定してください。`,
  cannotCheck: (target: string) =>
    `${target} の状態を確認できないので停止します。表示されたエラーを解消してから、再実行してください。`,
  duplicated: (target: string) => `${target} が複数あります。ダッシュボードで1件にしてから、再実行してください。`,
  creating: (target: string) => `作成します: ${target}`,
  enableR2:
    'R2 が有効になっていません。https://dash.cloudflare.com/ の R2 で有効にしてから、同じコマンドを再実行してください。',
  commandFailed: (command: string) =>
    `wrangler ${command} が失敗しました。表示されたエラーを解消してから、再実行してください。`,
  deployFailed: (detail: string) => `配備に失敗しました。原因を解消してから、再実行してください。\n${detail}`,
  secretsUnreadable: '登録済みの secret を確認できないので停止します。時間を置いて再実行してください。',
  vapidHalf:
    'VAPID の鍵が片方だけ登録されています。ダッシュボードで VAPID_PUBLIC_KEY と VAPID_PRIVATE_KEY の両方を削除してから、再実行してください。',
  waiting: (origin: string) => `${origin} の起動を確認しています (最大で約2分)。`,
  notReady: '起動を確認できませんでした。数分後に下の URL を開いてください。',
  invite: (url: string) =>
    `\n完了しました。次の URL を開いて、管理者のアカウントを作成してください。\n\n  ${url}\n\nこの URL を開いた人が管理者になるので、他人に渡さないでください。`,
  site: (origin: string) =>
    `\n完了しました。\n\n  ${origin}\n\n管理者の招待 URL を失った場合は、npx github:iwasa-kosui/iori invite で再発行できます。`,
  bluesky: 'Bluesky との連携は、ログイン後に設定画面でアプリパスワードを登録すると始まります。',
};

type Messages = typeof ja;

const en: Messages = {
  badOption: (detail) => `Invalid option: ${detail}\nRun npx github:iwasa-kosui/iori help for usage.`,
  nothingToDestroy: (path) =>
    `There is nothing to remove (${path} does not exist). The CLI only removes the iori recorded in setup.json.`,
  confirmMismatch: 'The name does not match, so nothing was deleted.',
  destroyInProgress:
    'The removal of iori is unfinished. To finish it, run npx github:iwasa-kosui/iori destroy again. To cancel it and keep using iori, run npx github:iwasa-kosui/iori destroy --cancel.',
  badName: (name) =>
    `The name "${name}" cannot be used. Use up to 49 lowercase letters, digits and hyphens, starting and ending with a letter or digit.`,
  badDomain: (host) => `"${host}" cannot be used as a custom domain. Give a host name such as iori.example.com.`,
  brokenSettings: (path) => `${path} cannot be read. Repair it, then run the command again.`,
  login: 'Logging in to Cloudflare. Approve the request in your browser.',
  loginFailed: 'Could not log in to Cloudflare. Fix the error shown above, then run the command again.',
  apiKeyUnsupported:
    'Authentication with CLOUDFLARE_API_KEY and CLOUDFLARE_EMAIL is not supported. Unset both and use wrangler login, or set CLOUDFLARE_API_TOKEN.',
  noAccount: 'No Cloudflare account was found. Check the permissions of the user you logged in with.',
  accountList: (accounts) =>
    ['You have more than one account.', ...accounts.map((a, i) => `  ${i + 1}) ${a.name} (${a.id})`)].join('\n'),
  askAccount: 'Number of the account to use: ',
  accountNotChosen:
    'Could not choose an account. Set CLOUDFLARE_ACCOUNT_ID to the account ID, then run the command again.',
  accountChanged: (saved) =>
    `Stopped because the account differs from the previous run (${saved}). Log in to that account, or set CLOUDFLARE_ACCOUNT_ID to it.`,
  nameChanged: (saved) => `The previous run used the name "${saved}". Remove --name or give the same name.`,
  nameChangedBeforeDeploy: (saved, path) =>
    `The previous run used the name "${saved}". To start over with another name, delete ${path} and run again. If you do not need the resources already created under "${saved}", delete them in the dashboard.`,
  badTimeZone: (value) => `"${value}" cannot be used as a time zone. Give an IANA name such as Asia/Tokyo.`,
  originChanged: (saved) =>
    `The public URL cannot be changed from ${saved}: follows and passkeys would break. Run again without --domain and --workers-dev.`,
  domainNeedsTerminal:
    'Stopped because this run attaches a custom domain for the first time. Without a terminal, wrangler overwrites existing DNS records and domains of other Workers without asking. Remove pipes and redirects and run it directly in a terminal.',
  previousDomain: (host, name) =>
    `If the previous domain ${host} is still attached, remove it in the dashboard under Workers & Pages → ${name} → Settings → Domains.`,
  badFeedUrl: 'IORI_INTEREST_FEED_URL must be an https URL.',
  notDeployed: 'The deployment has not completed yet. Run npx github:iwasa-kosui/iori deploy first.',
  notReleased:
    'The database changes were applied, but no new version was deployed. If you answered no to a wrangler question, check it and run again.',
  notInteractive:
    'Cannot ask questions on a non-interactive terminal. Pass --yes and the options you need (--name, --domain).',
  askName: `Worker name [${DEFAULT_NAME}]: `,
  notice: (account, name, timeZone) => {
    const r = resourceNames(name);
    return [
      '',
      'You need two things before you start.',
      '  - The Workers Paid plan (from $5 per month). The number of cron triggers and the CPU time of password verification exceed the Free plan.',
      '  - R2 enabled in the Cloudflare dashboard.',
      '',
      `These resources will be created in the account ${account}.`,
      `  Worker: ${name}`,
      `  D1: ${r.database}`,
      `  KV: ${r.kv}`,
      `  R2: ${r.uploads}, ${r.archive}`,
      `  Queue: ${r.queue}, ${r.deadLetterQueue}`,
      '',
      `Default time zone: ${timeZone} (change it with --time-zone <IANA name>)`,
      '',
    ].join('\n');
  },
  confirm: 'Continue? [y/N]: ',
  aborted: 'Cancelled. Nothing was created.',
  subdomainLookupFailed: (status) =>
    `Could not read your workers.dev subdomain (HTTP ${status}). Wait a while, then run the command again.`,
  subdomainExplain:
    'Your account has no workers.dev subdomain yet. It is shared by every Worker in the account, and the URL becomes https://<worker name>.<subdomain>.workers.dev.',
  askSubdomain: 'Subdomain to register: ',
  subdomainInvalid: 'Use lowercase letters, digits and hyphens.',
  subdomainRejected: (detail) => `Could not register it: ${detail}`,
  subdomainRequired:
    'A workers.dev subdomain is required. Register one under Workers & Pages at https://dash.cloudflare.com/, then run the command again.',
  workerExists: (name, path) =>
    `The Worker "${name}" already exists, so nothing was overwritten. Give another name with --name. To update an iori created on another machine, copy its setup.json to ${path}, then run again.`,
  resourceExists: (target) => `${target} already exists, so nothing was created. Give another name with --name.`,
  cannotCheck: (target) =>
    `Stopped because the state of ${target} could not be checked. Fix the error shown above, then run the command again.`,
  duplicated: (target) => `There is more than one ${target}. Keep only one in the dashboard, then run again.`,
  creating: (target) => `Creating: ${target}`,
  enableR2: 'R2 is not enabled. Enable it under R2 at https://dash.cloudflare.com/, then run the same command again.',
  commandFailed: (command) => `wrangler ${command} failed. Fix the error shown above, then run the command again.`,
  deployFailed: (detail) => `The deployment failed. Fix the cause, then run the command again.\n${detail}`,
  secretsUnreadable: 'Stopped because the registered secrets could not be checked. Wait a while, then run again.',
  vapidHalf:
    'Only one of the VAPID keys is registered. Delete both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in the dashboard, then run again.',
  waiting: (origin) => `Waiting for ${origin} to start (up to about 2 minutes).`,
  notReady: 'Could not confirm that the site is up. Open the URL below in a few minutes.',
  invite: (url) =>
    `\nDone. Open this URL to create the administrator account.\n\n  ${url}\n\nWhoever opens this URL becomes the administrator, so do not share it.`,
  site: (origin) =>
    `\nDone.\n\n  ${origin}\n\nIf you lost the administrator invite URL, run npx github:iwasa-kosui/iori invite to issue a new one.`,
  bluesky: 'To connect Bluesky, sign in and register an app password on the settings page.',
};

const messagesFor = (env: Record<string, string | undefined>): Messages =>
  (env.LC_ALL || env.LANG || '').startsWith('ja') ? ja : en;

const parseOptions = (argv: readonly string[], t: Messages) => {
  let values;
  try {
    values = parseArgs({
      args: [...argv],
      options: {
        name: { type: 'string' },
        domain: { type: 'string' },
        'workers-dev': { type: 'boolean', default: false },
        'ai-bot': { type: 'boolean', default: false },
        'no-ai-bot': { type: 'boolean', default: false },
        'time-zone': { type: 'string' },
        yes: { type: 'boolean', default: false },
        'new-invite': { type: 'boolean', default: false },
        destroy: { type: 'boolean', default: false },
        confirm: { type: 'string' },
        cancel: { type: 'boolean', default: false },
      },
    }).values;
  } catch (error) {
    throw new Error(t.badOption(error instanceof Error ? error.message : String(error)), { cause: error });
  }
  const given = Object.entries(values).filter(([, value]) => value !== false).map(([key]) => key);
  const unexpected = values.destroy
    ? given.filter((key) => !['destroy', 'confirm', 'cancel'].includes(key))
    : given.filter((key) => key === 'confirm' || key === 'cancel');
  if (values.cancel && values.confirm !== undefined) unexpected.push('confirm');
  if (unexpected.length > 0) throw new Error(t.badOption(unexpected.map((key) => `--${key}`).join(' ')));
  const domain = values.domain?.toLowerCase();
  if (values.name !== undefined && !NAME_PATTERN.test(values.name)) throw new Error(t.badName(values.name));
  if (domain !== undefined && (!HOST_PATTERN.test(domain) || domain.endsWith('.workers.dev'))) {
    throw new Error(t.badDomain(domain));
  }
  if (domain !== undefined && values['workers-dev']) throw new Error(t.badOption('--domain --workers-dev'));
  if (values['ai-bot'] && values['no-ai-bot']) throw new Error(t.badOption('--ai-bot --no-ai-bot'));
  const timeZone = values['time-zone'];
  if (timeZone !== undefined && !isTimeZone(timeZone)) throw new Error(t.badTimeZone(timeZone));
  return {
    name: values.name,
    domain,
    timeZone,
    workersDev: values['workers-dev'],
    aiBot: values['ai-bot'] ? true : values['no-ai-bot'] ? false : undefined,
    yes: values.yes,
    newInvite: values['new-invite'],
    destroy: values.destroy,
    confirm: values.confirm,
    cancel: values.cancel,
  };
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const jsonObjectIn = (text: string): Record<string, unknown> | undefined => {
  const parsed = parseJson(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  return parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : undefined;
};

const plainText = ({ stdout, stderr }: WranglerResult): string =>
  stripVTControlCharacters(`${stderr ?? ''}\n${stdout}`).replace(/\s+/g, ' ');

const hasErrorCode = (body: unknown, code: number): boolean => {
  const errors = (body as { errors?: unknown } | null | undefined)?.errors;
  return Array.isArray(errors) && errors.some((error) => error?.code === code);
};

const readSettings = (path: string, t: Messages): Settings | undefined => {
  if (!existsSync(path)) return undefined;
  const value = parseJson(readFileSync(path, 'utf8')) as Partial<Settings> | null | undefined;
  const isText = (field: unknown) => typeof field === 'string' && field.length > 0;
  if (
    !value || !isText(value.accountId) || !isText(value.name) || !isText(value.timeZone)
    || typeof value.aiBot !== 'boolean' || !isText(value.origin) || !URL.canParse(value.origin!)
    || (value.deployed !== undefined && typeof value.deployed !== 'boolean')
    || (value.interestFeedUrl !== undefined && !isText(value.interestFeedUrl))
    || (value.previousDomains !== undefined
      && !(Array.isArray(value.previousDomains) && value.previousDomains.every(isText)))
    || (value.destroying !== undefined && typeof value.destroying !== 'boolean')
  ) {
    throw new Error(t.brokenSettings(path));
  }
  return value as Settings;
};

const isWorkersDev = (origin: string): boolean => new URL(origin).hostname.endsWith('.workers.dev');

const writeSettings = (path: string, settings: Settings): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
  chmodSync(path, 0o600);
};

const askInTerminal = async (question: string): Promise<string | undefined> => {
  if (!process.stdin.isTTY) return undefined;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question(question);
  } finally {
    terminal.close();
  }
};

export const setup = async ({
  argv = process.argv.slice(2),
  env = process.env,
  run = runWrangler,
  fetchImpl = fetch,
  ask = askInTerminal,
  settingsPath = env.IORI_SETTINGS_PATH || defaultSettingsPath,
  terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  accountConfigPath = defaultAccountConfigPath,
  deployImpl = deploy,
  generate = secretGenerators,
  sleep = (milliseconds: number) => delay(milliseconds),
  log = (message: string) => console.log(message),
}: {
  argv?: readonly string[];
  env?: Record<string, string | undefined>;
  run?: RunWrangler;
  fetchImpl?: SetupFetch;
  /** 対話できないときは undefined を返す */
  ask?: (question: string) => Promise<string | undefined>;
  settingsPath?: string;
  /** 標準入力と標準出力の両方が端末かどうか */
  terminal?: boolean;
  accountConfigPath?: string;
  deployImpl?: typeof deploy;
  generate?: SecretGenerators;
  sleep?: (milliseconds: number) => Promise<unknown>;
  log?: (message: string) => void;
} = {}): Promise<void> => {
  const t = messagesFor(env);
  const options = parseOptions(argv, t);
  const saved = readSettings(settingsPath, t);
  if (options.destroy) {
    if (saved === undefined) throw new Error(t.nothingToDestroy(settingsPath));
    if (options.confirm !== undefined && options.confirm !== saved.name) throw new Error(t.confirmMismatch);
  }
  if (!options.destroy && saved?.destroying) throw new Error(t.destroyInProgress);
  const deployedBefore = saved?.deployed === true;
  if (saved !== undefined) {
    if (options.name !== undefined && options.name !== saved.name) {
      throw new Error(
        deployedBefore ? t.nameChanged(saved.name) : t.nameChangedBeforeDeploy(saved.name, settingsPath),
      );
    }
    const movesDomain = options.domain !== undefined && `https://${options.domain}` !== saved.origin;
    if (deployedBefore && (movesDomain || (options.workersDev && !isWorkersDev(saved.origin)))) {
      throw new Error(t.originChanged(saved.origin));
    }
  }
  if (options.newInvite) {
    if (!deployedBefore) throw new Error(t.notDeployed);
  } else if (!deployedBefore && !options.destroy) {
    const keepsCustomDomain = !options.workersDev && saved !== undefined && !isWorkersDev(saved.origin);
    const attachesDomain = options.domain !== undefined || keepsCustomDomain;
    if (attachesDomain && !terminal) throw new Error(t.domainNeedsTerminal);
  }
  const feedUrl = env.IORI_INTEREST_FEED_URL?.trim();
  if (!options.newInvite && !options.destroy && feedUrl && !isHttpsUrl(feedUrl)) throw new Error(t.badFeedUrl);
  // 未設定なら保存値を使い、空文字なら消去する。
  const interestFeedUrl = feedUrl === undefined ? saved?.interestFeedUrl : feedUrl || undefined;

  const hidden: string[] = [];
  const redact = (text: string) => hidden.reduce((result, value) => result.replaceAll(value, '***'), text);
  const show = (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length > 0) log(redact(trimmed));
  };
  let accountArgs: readonly string[] = [];
  const withAccount = (args: readonly string[]) => args.includes('--config') ? args : [...args, ...accountArgs];
  const quietly = (args: readonly string[], extra: WranglerOptions = {}) =>
    run(withAccount(args), { capture: true, captureStderr: true, ...extra });
  const showFailure = (result: WranglerResult) => {
    show(result.stderr ?? '');
    show(result.stdout);
  };
  const wrangler = (args: readonly string[], extra?: WranglerOptions): string => {
    const result = quietly(args, extra);
    if (result.status !== 0) {
      showFailure(result);
      if (plainText(result).includes(`code: ${R2_NOT_ENABLED}`)) throw new Error(t.enableR2);
      throw new Error(t.commandFailed(args.slice(0, 3).join(' ')));
    }
    return result.stdout;
  };
  const question = async (text: string): Promise<string> => {
    const answer = await ask(text);
    if (answer === undefined) throw new Error(t.notInteractive);
    return answer.trim();
  };

  const whoami = () => quietly(['whoami', '--json']);
  let identity = whoami();
  if (identity.status !== 0) {
    log(t.login);
    if (run(['login']).status !== 0) throw new Error(t.loginFailed);
    identity = whoami();
    if (identity.status !== 0) {
      showFailure(identity);
      throw new Error(t.loginFailed);
    }
  }
  const accounts = (jsonObjectIn(identity.stdout)?.accounts ?? []) as Account[];

  const readToken = (): string => {
    const credentials = quietly(['auth', 'token', '--json']);
    // stdout はトークンを含むので、失敗しても表示しない。
    if (credentials.status !== 0) {
      show(credentials.stderr ?? '');
      throw new Error(t.loginFailed);
    }
    const credential = jsonObjectIn(credentials.stdout);
    if (credential?.type === 'api_key') throw new Error(t.apiKeyUnsupported);
    const value = credential?.token;
    if (typeof value !== 'string' || value.length === 0) throw new Error(t.loginFailed);
    hidden.push(value);
    return value;
  };
  let token = readToken();
  const authorization = { Authorization: `Bearer ${token}` };

  const chooseAccount = async (): Promise<string> => {
    const fromEnv = env.CLOUDFLARE_ACCOUNT_ID?.trim() || undefined;
    if (saved !== undefined) {
      const available = fromEnv === undefined
        ? accounts.some((account) => account.id === saved.accountId)
        : fromEnv === saved.accountId;
      if (!available) throw new Error(t.accountChanged(saved.accountId));
      return saved.accountId;
    }
    if (fromEnv !== undefined) return fromEnv;
    if (accounts.length === 0) throw new Error(t.noAccount);
    if (accounts.length === 1) return accounts[0].id;
    if (options.yes) throw new Error(t.accountNotChosen);
    log(t.accountList(accounts));
    for (let attempt = 0; attempt < MAX_ANSWERS; attempt++) {
      const account = accounts[Number(await question(t.askAccount)) - 1];
      if (account !== undefined) return account.id;
    }
    throw new Error(t.accountNotChosen);
  };
  const accountId = await chooseAccount();
  env.CLOUDFLARE_ACCOUNT_ID = accountId;
  // wrangler は上位ディレクトリの設定ファイルの account_id を環境変数より優先するので、--config で固定する。
  mkdirSync(dirname(accountConfigPath), { recursive: true });
  writeFileSync(accountConfigPath, JSON.stringify({ account_id: accountId }) + '\n', { mode: 0o600 });
  chmodSync(accountConfigPath, 0o600);
  accountArgs = ['--config', accountConfigPath];

  const listSecrets = (name: string): Set<string> => {
    const listed = parseJson(wrangler(['secret', 'list', '--name', name, '--format', 'json']));
    if (!Array.isArray(listed) || !listed.every((secret) => typeof secret?.name === 'string')) {
      throw new Error(t.secretsUnreadable);
    }
    return new Set(listed.map((secret) => secret.name as string));
  };
  const putSecrets = (name: string, secrets: Record<string, string>): void => {
    hidden.push(...Object.values(secrets));
    wrangler(['secret', 'bulk', '--name', name], {
      input: JSON.stringify(secrets),
      // false だと wrangler がリクエスト本文をデバッグログのファイルに書く。
      env: { WRANGLER_LOG_SANITIZE: 'true' },
    });
  };
  const inviteUrl = (origin: string, code: string) => `${origin}/sign-up?invite=${code}`;

  if (options.newInvite && saved !== undefined) {
    // 存在しない Worker に secret bulk を実行すると空の Worker が作られるので、先に一覧で確かめる。
    listSecrets(saved.name);
    const code = generate.inviteCode();
    putSecrets(saved.name, { IORI_OWNER_INVITE_CODE: code });
    log(t.invite(inviteUrl(saved.origin, code)));
    return;
  }

  const chooseName = async (): Promise<string> => {
    if (saved !== undefined) return saved.name;
    if (options.name !== undefined) return options.name;
    if (options.yes) return DEFAULT_NAME;
    for (let attempt = 1;; attempt++) {
      const answer = (await question(t.askName)) || DEFAULT_NAME;
      if (NAME_PATTERN.test(answer)) return answer;
      if (attempt === MAX_ANSWERS) throw new Error(t.badName(answer));
      log(t.badName(answer));
    }
  };
  const name = await chooseName();
  const resources = resourceNames(name);

  const timeZone = options.timeZone ?? saved?.timeZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (saved === undefined) {
    const accountName = accounts.find((account) => account.id === accountId)?.name;
    log(t.notice(accountName === undefined ? accountId : `${accountName} (${accountId})`, name, timeZone));
    if (!options.yes && !/^y(es)?$/i.test(await question(t.confirm))) throw new Error(t.aborted);
  }

  const workersDevOrigin = async (): Promise<string> => {
    const url = `${API}/accounts/${accountId}/workers/subdomain`;
    const request = async (init: { method?: string; body?: string } = {}) => {
      const response = await fetchImpl(url, {
        ...init,
        headers: { ...authorization, 'Content-Type': 'application/json' },
      });
      const body = await response.json().catch(() => undefined) as
        | { success?: boolean; result?: { subdomain?: string } | null; errors?: { message?: string }[] }
        | undefined;
      return { status: response.status, body };
    };
    const originOf = (subdomain: string) => `https://${name}.${subdomain}.workers.dev`;
    const current = await request();
    if (current.body?.success === true && current.body.result?.subdomain) {
      return originOf(current.body.result.subdomain);
    }
    if (current.body?.success !== true && !hasErrorCode(current.body, SUBDOMAIN_NOT_REGISTERED)) {
      throw new Error(t.subdomainLookupFailed(current.status));
    }
    if (options.yes) throw new Error(t.subdomainRequired);
    log(t.subdomainExplain);
    for (let attempt = 0; attempt < MAX_ANSWERS; attempt++) {
      const subdomain = (await question(t.askSubdomain)).toLowerCase();
      if (subdomain === '') break;
      if (!SUBDOMAIN_PATTERN.test(subdomain)) {
        log(t.subdomainInvalid);
        continue;
      }
      const registered = await request({ method: 'PUT', body: JSON.stringify({ subdomain }) });
      if (registered.body?.success === true) return originOf(subdomain);
      log(t.subdomainRejected(
        registered.body?.errors?.map((error) => error.message).join(', ') ?? `HTTP ${registered.status}`,
      ));
    }
    throw new Error(t.subdomainRequired);
  };

  const list = (args: readonly string[], target: string) => {
    const listing = parseJson(wrangler(args));
    if (!Array.isArray(listing)) throw new Error(t.cannotCheck(target));
    return listing;
  };
  const countByName = (args: readonly string[], key: string, value: string, target: string): number =>
    list(args, target).filter((entry) => entry?.[key] === value).length;
  const databaseCount = () =>
    countByName(['d1', 'list', '--json'], 'name', resources.database, `D1 "${resources.database}"`);

  const findDeployments = (): { id?: string; created_on?: string }[] | undefined => {
    const target = `Worker "${name}"`;
    const deployments = quietly(['deployments', 'list', '--name', name, '--json']);
    if (deployments.status !== 0) {
      if (WORKER_NOT_FOUND.test(plainText(deployments))) return undefined;
      showFailure(deployments);
      throw new Error(t.cannotCheck(target));
    }
    const listing = parseJson(deployments.stdout);
    if (!Array.isArray(listing)) throw new Error(t.cannotCheck(target));
    return listing;
  };
  const listDeployments = () => findDeployments() ?? [];
  const latestDeploymentId = (): string | undefined =>
    listDeployments().toSorted((a, b) => String(a.created_on).localeCompare(String(b.created_on))).at(-1)?.id;
  const kvCount = () => countByName(['kv', 'namespace', 'list'], 'title', resources.kv, `KV "${resources.kv}"`);
  const inspectBucket = async (bucket: string, send: SetupFetch): Promise<'exists' | 'missing' | 'disabled'> => {
    let disabled = false;
    const state = await checkR2Bucket({
      accountId,
      apiToken: token,
      name: bucket,
      fetchImpl: async (url, init) => {
        const response = await send(url, init);
        if (response.status !== 200 && response.status !== 404) {
          disabled = hasErrorCode(await response.json().catch(() => undefined), R2_NOT_ENABLED);
        }
        return response;
      },
    });
    if (disabled) return 'disabled';
    if (state.state === 'unknown') throw new Error(t.cannotCheck(`R2 "${bucket}" (${state.reason})`));
    return state.state;
  };
  const bucketExists = async (bucket: string): Promise<boolean> => {
    const state = await inspectBucket(bucket, fetchImpl);
    if (state === 'disabled') throw new Error(t.enableR2);
    return state === 'exists';
  };
  const queueExists = (queue: string): boolean => {
    const info = quietly(['queues', 'info', queue]);
    if (info.status === 0 && isQueueInfoFor(info.stdout, queue)) return true;
    if (info.status === 0 || !plainText(info).includes(`Queue "${queue}" does not exist`)) {
      showFailure(info);
      throw new Error(t.cannotCheck(`Queue "${queue}"`));
    }
    return false;
  };
  const buckets = [resources.uploads, resources.archive];
  const queues = [resources.queue, resources.deadLetterQueue];

  if (options.destroy && saved !== undefined) {
    await destroy({
      japanese: t === ja,
      accountId,
      name,
      resources,
      origin: saved.origin,
      previousDomains: saved.previousDomains ?? [],
      confirmation: options.confirm,
      settingsPath,
      sourceRoot: resolve(appRoot, '../..'),
      wrangler,
      quietly,
      showFailure,
      list,
      workerExists: () => findDeployments() !== undefined,
      queueExists,
      inspectBucket,
      cancel: options.cancel,
      wasDestroying: saved.destroying === true,
      markDestroying: () => writeSettings(settingsPath, { ...saved, destroying: true }),
      clearDestroying: () => writeSettings(settingsPath, { ...saved, destroying: undefined }),
      fetchImpl,
      token: () => token,
      renewToken: () => {
        token = readToken();
      },
      redact,
      ask,
      sleep,
      log,
    });
    return;
  }

  const refuseExisting = async (): Promise<void> => {
    if (findDeployments() !== undefined) throw new Error(t.workerExists(name, settingsPath));
    if (databaseCount() > 0) throw new Error(t.resourceExists(`D1 "${resources.database}"`));
    if (kvCount() > 0) throw new Error(t.resourceExists(`KV "${resources.kv}"`));
    for (const bucket of buckets) {
      if (await bucketExists(bucket)) throw new Error(t.resourceExists(`R2 "${bucket}"`));
    }
    for (const queue of queues) {
      if (queueExists(queue)) throw new Error(t.resourceExists(`Queue "${queue}"`));
    }
  };

  let settings: Settings;
  if (saved === undefined) {
    const origin = options.domain === undefined ? await workersDevOrigin() : `https://${options.domain}`;
    await refuseExisting();
    settings = { accountId, name, origin, timeZone, aiBot: options.aiBot ?? false, interestFeedUrl };
  } else {
    let origin = saved.origin;
    if (!deployedBefore && options.domain !== undefined) origin = `https://${options.domain}`;
    if (!deployedBefore && options.workersDev) origin = await workersDevOrigin();
    const previousDomains = new Set(saved.previousDomains);
    if (!isWorkersDev(saved.origin)) previousDomains.add(new URL(saved.origin).hostname);
    previousDomains.delete(new URL(origin).hostname);
    settings = {
      ...saved,
      origin,
      timeZone,
      aiBot: options.aiBot ?? saved.aiBot,
      interestFeedUrl,
      previousDomains: previousDomains.size > 0 ? [...previousDomains] : undefined,
    };
  }
  writeSettings(settingsPath, settings);

  const create = (target: string, args: readonly string[]) => {
    log(t.creating(target));
    wrangler(args);
  };
  const ensure = (target: string, count: number, args: readonly string[]) => {
    if (count > 1) throw new Error(t.duplicated(target));
    if (count === 0) create(target, args);
  };
  ensure(
    `D1 "${resources.database}"`,
    databaseCount(),
    ['d1', 'create', resources.database, '--location', 'enam'],
  );
  ensure(`KV "${resources.kv}"`, kvCount(), ['kv', 'namespace', 'create', resources.kv]);
  for (const bucket of buckets) {
    if (!await bucketExists(bucket)) create(`R2 "${bucket}"`, ['r2', 'bucket', 'create', bucket]);
  }
  for (const queue of queues) {
    if (!queueExists(queue)) create(`Queue "${queue}"`, ['queues', 'create', queue]);
  }

  const template = JSON.parse(stripJsonc(readFileSync(templatePath, 'utf8')));
  template.vars.IORI_AI_AGENT_BOT = settings.aiBot ? 'enabled' : 'disabled';
  const host = new URL(settings.origin).hostname;
  if (!isWorkersDev(settings.origin)) {
    template.routes = [{ pattern: host, custom_domain: true }];
    template.workers_dev = false;
  }
  const attachesCustomDomain = !deployedBefore && !isWorkersDev(settings.origin);
  const previousDeployment = latestDeploymentId();
  try {
    await deployImpl({
      env: {
        ...env,
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
        IORI_WORKER_NAME: name,
        ORIGIN: settings.origin,
        VAPID_SUBJECT: settings.origin,
        DEFAULT_TIME_ZONE: settings.timeZone,
        IORI_INTEREST_FEED_URL: settings.interestFeedUrl,
        IORI_D1_DATABASE_NAME: resources.database,
        IORI_KV_NAMESPACE_TITLE: resources.kv,
        IORI_R2_BUCKET_NAME: resources.uploads,
        IORI_R2_EVENT_ARCHIVE_BUCKET_NAME: resources.archive,
        IORI_QUEUE_NAME: resources.queue,
        IORI_DLQ_NAME: resources.deadLetterQueue,
        IORI_D1_DATABASE_ID: undefined,
        IORI_KV_NAMESPACE_ID: undefined,
        IORI_QUEUE_CONSUMER: undefined,
        IORI_REQUIRE_EXISTING_WORKER: undefined,
      },
      template: JSON.stringify(template),
      fetchImpl,
      run: (command, extra) => {
        const args = withAccount(command);
        // CI=true は wrangler deploy の DNS レコード上書きの確認にも自動で同意するので、migration にだけ渡す。
        if (args[0] === 'd1' && args[1] === 'migrations') return run(args, { ...extra, env: { CI: 'true' } });
        // CI=false で wrangler の CI 判定がすべて止まり、端末では独自ドメインの上書きを確認する。
        if (args[0] === 'deploy' && attachesCustomDomain) return run(args, { ...extra, env: { CI: 'false' } });
        return run(args, extra);
      },
    });
  } catch (error) {
    throw new Error(t.deployFailed(redact(error instanceof Error ? error.message : String(error))), { cause: error });
  }

  // wrangler deploy は確認で「いいえ」を選んでも終了コード 0 を返すことがある。
  const currentDeployment = latestDeploymentId();
  if (currentDeployment === undefined || currentDeployment === previousDeployment) throw new Error(t.notReleased);
  writeSettings(settingsPath, { ...settings, deployed: true });

  const registered = listSecrets(name);
  if (registered.has('VAPID_PUBLIC_KEY') !== registered.has('VAPID_PRIVATE_KEY')) throw new Error(t.vapidHalf);
  const inviteCode = registered.has('IORI_OWNER_INVITE_CODE') ? undefined : generate.inviteCode();
  const secrets: Record<string, string> = {
    ...(inviteCode === undefined ? {} : { IORI_OWNER_INVITE_CODE: inviteCode }),
    ...(registered.has('VAPID_PUBLIC_KEY') ? {} : generate.vapidKeys()),
    ...(registered.has('BLUESKY_CREDENTIAL_KEY') ? {} : { BLUESKY_CREDENTIAL_KEY: generate.credentialKey() }),
  };
  if (Object.keys(secrets).length > 0) putSecrets(name, secrets);

  const isReady = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < READY_ATTEMPTS; attempt++) {
      if (attempt > 0) await sleep(READY_INTERVAL_MS);
      try {
        const response = await fetchImpl(`${settings.origin}/readyz`, {
          headers: {},
          signal: AbortSignal.timeout(READY_INTERVAL_MS),
        });
        if (response.status === 200) return true;
      } catch {
        continue;
      }
    }
    return false;
  };
  log(t.waiting(settings.origin));
  if (!await isReady()) log(t.notReady);
  log(
    inviteCode === undefined
      ? t.site(settings.origin)
      : t.invite(inviteUrl(settings.origin, inviteCode)),
  );
  log(t.bluesky);
  for (const previous of settings.previousDomains ?? []) log(t.previousDomain(previous, name));
  // 案内は表示するまで残し、途中で失敗した後の再実行でも表示する。
  writeSettings(settingsPath, { ...settings, deployed: true, previousDomains: undefined });
};

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    await setup();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
