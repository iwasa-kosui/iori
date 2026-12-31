/** ビルドが版を書き出す先 */
export const CLIENT_BUILD_PATH = '/static/build.json';

// workerd と DOM の Response は型が合わないので、使う部分だけを受け取る
type AssetResponse = Readonly<{ ok: boolean; json: () => Promise<unknown> }>;
type Assets = Readonly<{ fetch: (url: string) => Promise<AssetResponse> }>;

const resolvedVersions = new WeakMap<Assets, string>();

export const resolveClientBuild = async (assets: Assets | undefined, origin: string): Promise<string | undefined> => {
  if (assets === undefined) return undefined;
  const cached = resolvedVersions.get(assets);
  if (cached !== undefined) return cached;
  try {
    const response = await assets.fetch(new URL(CLIENT_BUILD_PATH, origin).href);
    if (!response.ok) return undefined;
    const body = await response.json() as { version?: unknown } | null;
    if (typeof body?.version !== 'string') return undefined;
    resolvedVersions.set(assets, body.version);
    return body.version;
  } catch {
    return undefined;
  }
};

/** 画面内の移動は、disabled のときだけ止める */
export const isClientNavEnabled = (value: string | undefined): boolean => value !== 'disabled';
