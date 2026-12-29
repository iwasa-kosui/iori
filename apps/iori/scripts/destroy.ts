import { rmSync } from 'node:fs';

import type { WranglerResult } from './deploy.ts';

export type ApiResponse = {
  status: number;
  json: () => Promise<unknown>;
  headers?: { get: (name: string) => string | null };
};

type Resources = {
  database: string;
  kv: string;
  uploads: string;
  archive: string;
  queue: string;
  deadLetterQueue: string;
};

export type DestroyContext = {
  japanese: boolean;
  accountId: string;
  name: string;
  resources: Resources;
  origin: string;
  previousDomains: readonly string[];
  confirmation: string | undefined;
  settingsPath: string;
  sourceRoot: string;
  wrangler: (args: readonly string[]) => string;
  quietly: (args: readonly string[]) => WranglerResult;
  showFailure: (result: WranglerResult) => void;
  list: (args: readonly string[], target: string) => { name?: unknown; title?: unknown; id?: unknown }[];
  workerExists: () => boolean;
  queueExists: (queue: string) => boolean;
  inspectBucket: (
    bucket: string,
    send: (url: string) => Promise<ApiResponse>,
  ) => Promise<'exists' | 'missing' | 'disabled'>;
  cancel: boolean;
  wasDestroying: boolean;
  markDestroying: () => void;
  clearDestroying: () => void;
  fetchImpl: (
    url: string,
    init: { method: string; headers: Record<string, string>; signal: AbortSignal },
  ) => Promise<ApiResponse>;
  token: () => string;
  renewToken: () => void;
  redact: (text: string) => string;
  ask: (question: string) => Promise<string | undefined>;
  sleep: (milliseconds: number) => Promise<unknown>;
  log: (message: string) => void;
};

type Step = { label: string; resource: boolean; worker?: boolean; remove: () => unknown };

type ApiBody = { success?: boolean; result?: unknown; errors?: { code?: number; message?: string }[] };

type Reference = { service?: string; script?: string };

type References = {
  services?: { incoming?: Reference[] | null; pages_function?: boolean } | null;
  durable_objects?: Reference[] | null;
  dispatch_outbounds?: Reference[] | null;
};

const API = 'https://api.cloudflare.com/client/v4';
// Cloudflare の API は流量を制限するので、同時に送る数を抑える。
const CONCURRENCY = 4;
const PAGE_SIZE = 100;
const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 300_000;
const REQUEST_TIMEOUT_MS = 60_000;
const R2_BUCKET_NOT_EMPTY = 10008;

const ja = {
  target: (origin: string) => `\n${origin} の iori を削除します。`,
  targets: '削除するもの:',
  none: '削除するリソースは残っていません。保存した設定だけを削除します。',
  filled: '中身があります',
  warning:
    '\n投稿・アカウント・画像がすべて消え、元に戻せません。\n他のサーバーに届いた投稿は残ります。同じ URL で作り直してもフォロー関係は戻りません。\n',
  ask: (name: string) => `削除するには iori の名前 (${name}) を入力してください: `,
  mismatch: '名前が一致しないので、何も削除していません。',
  notInteractive: '対話できない端末なので、何も削除していません。--confirm <名前> を指定してください。',
  duplicated: (target: string) =>
    `${target} が複数あるので、何も削除せずに停止します。ダッシュボードで1件にしてから、再実行してください。`,
  cannotCheck: (target: string) => `${target} の状態を確認できないので停止します。`,
  consumer: 'Queue の consumer の登録',
  deleting: (target: string) => `削除します: ${target}`,
  objects: (bucket: string, count: number) => `R2 "${bucket}": オブジェクトを ${count} 件削除しました`,
  listFailed: (bucket: string, status: string) => `R2 "${bucket}" のオブジェクトの一覧を取得できません (${status})。`,
  objectFailed: (bucket: string, status: string) => `R2 "${bucket}" のオブジェクトを削除できません (${status})。`,
  dotKey: (bucket: string, key: string) =>
    `R2 "${bucket}" のキー "${key}" は安全に削除できないので、削除を送らずに停止します。ダッシュボードの R2 で "${bucket}" のオブジェクトを削除してから、再実行してください。`,
  bucketFailed: (bucket: string, detail: string) => `R2 "${bucket}" を削除できません (${detail})。`,
  referenced: (referrers: string) =>
    `別の Worker がこの iori を参照しているので、何も削除せずに停止します。\n${referrers}\n参照を外してから、再実行してください。`,
  pagesProject: 'Pages のプロジェクト',
  referencesFailed: (status: string) => `Worker の参照元を確認できないので停止します (${status})。`,
  referencesForbidden:
    'API トークンの権限が不足しているので、Worker の参照元を確認できません (HTTP 403)。CLOUDFLARE_API_TOKEN を外して実行すると、wrangler login のログインで削除できます。',
  cancelled:
    '削除を取り消しました。npx github:iwasa-kosui/iori deploy を実行してください。Queue の consumer の登録が外れていた場合は、このデプロイで戻ります。',
  cannotCancel: (missing: string) =>
    `次のものが残っていないので、削除を取り消せません。\n${missing}\n削除を終えるには npx github:iwasa-kosui/iori destroy を再実行してください。`,
  deliveryStopped:
    'Queue の consumer を外したため、配送は止まっています。もう一度 destroy を実行すると削除を続けます。',
  deliveryUnknown:
    '配送が止まっている可能性があります。使い続ける場合は、npx github:iwasa-kosui/iori deploy を実行すると元に戻ります。',
  bucketNotEmpty: (bucket: string) =>
    `R2 "${bucket}" を削除できません。未完了のマルチパートアップロードが残っている可能性があります。ダッシュボードの R2 で "${bucket}" を削除してから、再実行してください。`,
  interrupted: (detail: string, remaining: string) =>
    `${detail}\n削除を中断しました。次のものが残っています。\n${remaining}\n原因を解消してから、もう一度 destroy を実行してください。`,
  unverified: (detail: string) =>
    `${detail}\n削除の結果を確認できないので、設定を残しています。もう一度 destroy を実行してください。`,
  done: '\n削除しました。',
  domain: (host: string) =>
    `独自ドメイン ${host} の割り当てと DNS レコードが残っている可能性があります。ダッシュボードで確認してください。`,
  kept: (path: string) => `ソースと dev のローカルデータは ${path} に残しています。`,
};

const en: typeof ja = {
  target: (origin) => `\nThis removes the iori at ${origin}.`,
  targets: 'To be deleted:',
  none: 'No resources are left. Only the saved settings will be deleted.',
  filled: 'not empty',
  warning:
    '\nAll posts, accounts and images will be deleted. This cannot be undone.\nPosts already delivered to other servers stay there. Creating iori again at the same URL does not restore follow relationships.\n',
  ask: (name) => `Type the iori name (${name}) to delete it: `,
  mismatch: 'The name does not match, so nothing was deleted.',
  notInteractive: 'Cannot ask on a non-interactive terminal, so nothing was deleted. Pass --confirm <name>.',
  duplicated: (target) =>
    `There is more than one ${target}, so nothing was deleted. Keep only one in the dashboard, then run again.`,
  cannotCheck: (target) => `Stopped because the state of ${target} could not be checked.`,
  consumer: 'the consumer of the queue',
  deleting: (target) => `Deleting: ${target}`,
  objects: (bucket, count) => `R2 "${bucket}": deleted ${count} objects`,
  listFailed: (bucket, status) => `Could not list the objects in R2 "${bucket}" (${status}).`,
  objectFailed: (bucket, status) => `Could not delete an object in R2 "${bucket}" (${status}).`,
  dotKey: (bucket, key) =>
    `The key "${key}" in R2 "${bucket}" cannot be deleted safely, so no request was sent. Delete the objects of "${bucket}" under R2 in the dashboard, then run again.`,
  bucketFailed: (bucket, detail) => `Could not delete R2 "${bucket}" (${detail}).`,
  referenced: (referrers) =>
    `Other Workers refer to this iori, so nothing was deleted.\n${referrers}\nRemove the references, then run again.`,
  pagesProject: 'a Pages project',
  referencesFailed: (status) => `Stopped because the references to the Worker could not be checked (${status}).`,
  referencesForbidden:
    'The API token lacks the permission to check the references to the Worker (HTTP 403). Run again without CLOUDFLARE_API_TOKEN to delete with the wrangler login.',
  cancelled:
    'The removal was cancelled. Run npx github:iwasa-kosui/iori deploy. If the queue consumer had been removed, this deployment restores it.',
  cannotCancel: (missing) =>
    `The removal cannot be cancelled because these are gone:\n${missing}\nTo finish it, run npx github:iwasa-kosui/iori destroy again.`,
  deliveryStopped:
    'The queue consumer was removed, so delivery has stopped. Run destroy again to continue the removal.',
  deliveryUnknown:
    'Delivery may have stopped. To keep using iori, run npx github:iwasa-kosui/iori deploy to restore it.',
  bucketNotEmpty: (bucket) =>
    `Could not delete R2 "${bucket}". Incomplete multipart uploads may be left. Delete "${bucket}" under R2 in the dashboard, then run again.`,
  interrupted: (detail, remaining) =>
    `${detail}\nThe removal stopped. These are left:\n${remaining}\nFix the cause, then run destroy again.`,
  unverified: (detail) => `${detail}\nThe result could not be checked, so the settings were kept. Run destroy again.`,
  done: '\nRemoved.',
  domain: (host) =>
    `The custom domain ${host} and its DNS record may still exist. Check them in the Cloudflare dashboard.`,
  kept: (path) => `The source and the local dev data are kept in ${path}.`,
};

export const destroy = async (context: DestroyContext): Promise<void> => {
  const t = context.japanese ? ja : en;
  const { name, resources, log } = context;
  const messageOf = (error: unknown) => context.redact(error instanceof Error ? error.message : String(error));

  const request = async (url: string, method: string): Promise<ApiResponse> => {
    let renewed = false;
    for (let attempt = 1;;) {
      const backoff = 1000 * 2 ** (attempt - 1);
      const token = context.token();
      let response: ApiResponse;
      try {
        response = await context.fetchImpl(url, {
          method,
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        if (attempt === MAX_ATTEMPTS) throw error;
        await context.sleep(backoff);
        attempt++;
        continue;
      }
      // 件数が多いと削除の途中で OAuth トークンが期限切れになる。
      if (response.status === 401 && !renewed) {
        renewed = true;
        // 同時に送った別のリクエストが取り直していれば、そのトークンを使う。
        if (token === context.token()) context.renewToken();
        continue;
      }
      if (attempt === MAX_ATTEMPTS || (response.status !== 429 && response.status < 500)) return response;
      const retryAfter = Number(response.headers?.get('retry-after') ?? Number.NaN) * 1000;
      await context.sleep(Math.min(Number.isFinite(retryAfter) ? retryAfter : backoff, MAX_WAIT_MS));
      attempt++;
    }
  };
  const call = async (path: string, method: string) => {
    const response = await request(`${API}/accounts/${context.accountId}/${path}`, method);
    const body = await response.json().catch(() => undefined) as ApiBody | null | undefined;
    return { status: response.status, ok: response.status === 200 && body?.success === true, body };
  };
  const objectsPath = (bucket: string) => `r2/buckets/${bucket}/objects`;
  const objectUrl = (bucket: string, key: string): string => {
    const segments = key.split('/');
    const base = `${API}/accounts/${context.accountId}/${objectsPath(bucket)}/`;
    const url = base + segments.map(encodeURIComponent).join('/');
    // 「.」「..」は URL の正規化で解決され、別のオブジェクトや別のバケットの削除になる。
    const { href } = new URL(url);
    if (segments.some((segment) => segment === '.' || segment === '..') || !href.startsWith(base) || href === base) {
      throw new Error(t.dotKey(bucket, key));
    }
    return url;
  };

  const listKeys = async (bucket: string): Promise<string[]> => {
    const { status, ok, body } = await call(`${objectsPath(bucket)}?per_page=${PAGE_SIZE}`, 'GET');
    const result = body?.result;
    if (!ok || !Array.isArray(result) || !result.every((object) => typeof object?.key === 'string')) {
      throw new Error(t.listFailed(bucket, `HTTP ${status}`));
    }
    return result.map((object) => object.key as string);
  };

  let objectsDeleted = false;
  const deleteObject = async (bucket: string, url: string): Promise<void> => {
    const response = await request(url, 'DELETE');
    if (response.status !== 200 && response.status !== 404) {
      throw new Error(t.objectFailed(bucket, `HTTP ${response.status}`));
    }
    objectsDeleted = true;
  };

  const emptyBucket = async (bucket: string): Promise<void> => {
    const deleted = new Set<string>();
    for (;;) {
      const keys = await listKeys(bucket);
      if (keys.length === 0) return;
      // 削除に成功したキーが一覧に残り続ける場合に、繰り返しを打ち切る。
      if (keys.every((key) => deleted.has(key))) throw new Error(t.bucketNotEmpty(bucket));
      // 1件も送る前に、ページ全体のキーを検査する。
      const urls = new Map(keys.map((key) => [key, objectUrl(bucket, key)]));
      for (let start = 0; start < keys.length; start += CONCURRENCY) {
        const batch = keys.slice(start, start + CONCURRENCY);
        const results = await Promise.allSettled(batch.map((key) => deleteObject(bucket, urls.get(key)!)));
        const failure = results.find((result) => result.status === 'rejected');
        if (failure !== undefined) throw failure.reason;
      }
      keys.forEach((key) => deleted.add(key));
      log(t.objects(bucket, deleted.size));
    }
  };

  const removeBucket = async (bucket: string): Promise<void> => {
    await emptyBucket(bucket);
    const { status, ok, body } = await call(`r2/buckets/${bucket}`, 'DELETE');
    if (ok || status === 404) return;
    const errors = body?.errors ?? [];
    if (errors.some((error) => error.code === R2_BUCKET_NOT_EMPTY || /not empty/i.test(error.message ?? ''))) {
      throw new Error(t.bucketNotEmpty(bucket));
    }
    throw new Error(t.bucketFailed(bucket, [`HTTP ${status}`, ...errors.map((error) => error.message)].join(' ')));
  };

  let consumerRemoved = false;
  const removeConsumer = (): void => {
    const args = ['queues', 'consumer', 'remove', resources.queue, name];
    const result = context.quietly(args);
    // 登録が無い場合も wrangler は失敗するので、その場合は外し終えたとみなす。
    const absent = () => `${result.stderr ?? ''}\n${result.stdout}`.replace(/\s+/g, ' ').includes('No worker consumer');
    if (result.status !== 0 && !absent()) {
      context.showFailure(result);
      throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed`);
    }
    consumerRemoved = true;
  };

  const findReferrers = async (): Promise<string[]> => {
    const read = async (path: string) => {
      const { status, ok, body } = await call(`workers/${path}`, 'GET');
      if (status === 403) throw new Error(t.referencesForbidden);
      if (!ok) throw new Error(t.referencesFailed(`HTTP ${status}`));
      return body?.result;
    };
    const references = await read(`scripts/${name}/references`) as References | null | undefined;
    const tails = await read(`tails/by-consumer/${name}`) as { producer?: Reference }[] | null | undefined;
    if (typeof references !== 'object' || references === null || !Array.isArray(tails)) {
      throw new Error(t.referencesFailed('HTTP 200'));
    }
    const others = (entries: readonly (Reference | undefined)[] | null | undefined, kind: string) =>
      (entries ?? [])
        .map((entry) => entry?.script ?? entry?.service)
        .filter((script) => script !== name)
        .map((script) => `  Worker ${script ?? '?'} (${kind})`);
    return [
      ...others(references.services?.incoming, 'Service Binding'),
      ...(references.services?.pages_function === true ? [`  ${t.pagesProject} (Service Binding)`] : []),
      ...others(references.durable_objects, 'Durable Object'),
      ...others(references.dispatch_outbounds, 'Dispatch Outbound'),
      ...others(tails.map((tail) => tail.producer), 'Tail Worker'),
    ];
  };

  const inventory = async (): Promise<Step[]> => {
    const worker = context.workerExists();
    // delete --force は参照元を確認しないので、ここで確認する。
    const referrers = worker ? await findReferrers() : [];
    if (referrers.length > 0) throw new Error(t.referenced(referrers.join('\n')));
    const queue = context.queueExists(resources.queue);
    const deadLetterQueue = context.queueExists(resources.deadLetterQueue);
    const database = `D1 "${resources.database}"`;
    const databases = context.list(['d1', 'list', '--json'], database)
      .filter((entry) => entry?.name === resources.database);
    const namespace = `KV "${resources.kv}"`;
    const namespaces = context.list(['kv', 'namespace', 'list'], namespace)
      .filter((entry) => entry?.title === resources.kv);
    if (databases.length > 1) throw new Error(t.duplicated(database));
    if (namespaces.length > 1) throw new Error(t.duplicated(namespace));
    const namespaceId = namespaces[0]?.id;
    if (namespaces.length === 1 && typeof namespaceId !== 'string') throw new Error(t.cannotCheck(namespace));

    const buckets: Step[] = [];
    for (const bucket of [resources.uploads, resources.archive]) {
      // R2 が無効なアカウントにはバケットが無い。
      if (await context.inspectBucket(bucket, (url) => request(url, 'GET')) !== 'exists') continue;
      // 一覧できないことを、何も削除しないうちに検出する。
      const filled = (await listKeys(bucket)).length > 0;
      buckets.push({
        label: `R2: ${bucket}${filled ? ` (${t.filled})` : ''}`,
        resource: true,
        remove: () => removeBucket(bucket),
      });
    }

    const step = (label: string, args: readonly string[]): Step => ({
      label,
      resource: true,
      remove: () => context.wrangler(args),
    });
    // consumer の登録が残る Worker は削除できず、Worker が使う Queue も削除できない。
    return [
      ...(worker && queue ? [{ label: t.consumer, resource: false, remove: removeConsumer }] : []),
      ...(worker ? [{ ...step(`Worker: ${name}`, ['delete', '--name', name, '--force']), worker: true }] : []),
      ...(queue ? [step(`Queue: ${resources.queue}`, ['queues', 'delete', resources.queue])] : []),
      ...(deadLetterQueue
        ? [step(`Queue: ${resources.deadLetterQueue}`, ['queues', 'delete', resources.deadLetterQueue])]
        : []),
      ...(databases.length === 1
        ? [step(`D1: ${resources.database}`, ['d1', 'delete', resources.database, '-y'])]
        : []),
      ...(typeof namespaceId === 'string'
        ? [step(`KV: ${resources.kv}`, ['kv', 'namespace', 'delete', '--namespace-id', namespaceId, '-y'])]
        : []),
      // Worker が動いている間は画像が増えるので、R2 は Worker の後に空にする。
      ...buckets,
    ];
  };

  const listOf = (steps: readonly Step[]) =>
    steps.filter((step) => step.resource).map((step) => `  ${step.label}`).join('\n');

  const missingResources = async (): Promise<string[]> => {
    const has = (args: readonly string[], key: 'name' | 'title', value: string, target: string) =>
      context.list(args, target).some((entry) => entry?.[key] === value);
    const missing: string[] = [];
    if (!context.workerExists()) missing.push(`Worker: ${name}`);
    if (!has(['d1', 'list', '--json'], 'name', resources.database, `D1 "${resources.database}"`)) {
      missing.push(`D1: ${resources.database}`);
    }
    if (!has(['kv', 'namespace', 'list'], 'title', resources.kv, `KV "${resources.kv}"`)) {
      missing.push(`KV: ${resources.kv}`);
    }
    for (const queue of [resources.queue, resources.deadLetterQueue]) {
      if (!context.queueExists(queue)) missing.push(`Queue: ${queue}`);
    }
    for (const bucket of [resources.uploads, resources.archive]) {
      const state = await context.inspectBucket(bucket, (url) => request(url, 'GET'));
      if (state !== 'exists') missing.push(`R2: ${bucket}`);
    }
    return missing;
  };

  if (context.cancel) {
    const missing = await missingResources();
    if (missing.length > 0) throw new Error(t.cannotCancel(missing.map((label) => `  ${label}`).join('\n')));
    context.clearDestroying();
    log(t.cancelled);
    return;
  }

  const steps = await inventory();
  log(t.target(context.origin));
  log(steps.some((step) => step.resource) ? `${t.targets}\n${listOf(steps)}` : t.none);
  log(t.warning);
  const answer = context.confirmation ?? await context.ask(t.ask(name));
  if (answer === undefined) throw new Error(t.notInteractive);
  if (answer.trim() !== name) throw new Error(t.mismatch);

  // コマンドが失敗しても一部は消えることがあるので、一覧を取り直して比べる。
  const untouched = async (): Promise<boolean> => {
    try {
      return !objectsDeleted && listOf(await inventory()) === listOf(steps);
    } catch {
      return false;
    }
  };

  context.markDestroying();
  for (const [index, step] of steps.entries()) {
    log(t.deleting(step.label));
    try {
      await step.remove();
    } catch (error) {
      if (index === 0 && !context.wasDestroying && await untouched()) context.clearDestroying();
      const message = t.interrupted(messageOf(error), listOf(steps.slice(index)));
      // 応答だけが失敗し、サーバー側では consumer が外れていることがある。
      const delivery = step.label === t.consumer
        ? `\n${t.deliveryUnknown}`
        : step.worker === true && consumerRemoved
        ? `\n${t.deliveryStopped}`
        : '';
      throw new Error(message + delivery, { cause: error });
    }
  }

  let remaining: Step[];
  try {
    remaining = (await inventory()).filter((step) => step.resource);
  } catch (error) {
    throw new Error(t.unverified(messageOf(error)), { cause: error });
  }
  if (remaining.length > 0) throw new Error(t.interrupted('', listOf(remaining)).trimStart());
  rmSync(context.settingsPath, { force: true });

  log(t.done);
  const hosts = [new URL(context.origin).hostname, ...context.previousDomains]
    .filter((host) => !host.endsWith('.workers.dev'));
  for (const host of new Set(hosts)) log(t.domain(host));
  log(t.kept(context.sourceRoot));
};
