/** ビルドが CSS のファイル名を書き出す先 */
export const STYLESHEET_MANIFEST_PATH = '/static/stylesheet.json';

/** ハッシュの無い固定の名前。ハッシュ付きの版が配備で消えたときと、名前を読めないときに使う */
export const STABLE_STYLESHEET_PATH = '/static/app.css';

const HASHED_STYLESHEET_PATH = /^\/static\/chunks\/app-[\w-]+\.css$/;

// workerd と DOM の Response は型が合わないので、使う部分だけを受け取る
type AssetResponse = Readonly<{ ok: boolean; json: () => Promise<unknown> }>;

type Assets = Readonly<{ fetch: (url: string) => Promise<AssetResponse> }>;

const resolvedHrefs = new WeakMap<Assets, string>();

const readManifest = async (assets: Assets, origin: string): Promise<string | undefined> => {
  try {
    const response = await assets.fetch(new URL(STYLESHEET_MANIFEST_PATH, origin).href);
    if (!response.ok) return undefined;
    const body = (await response.json()) as { href?: unknown } | null;
    return typeof body?.href === 'string' && HASHED_STYLESHEET_PATH.test(body.href) ? body.href : undefined;
  } catch {
    return undefined;
  }
};

export const resolveStylesheetHref = async (assets: Assets | undefined, origin: string): Promise<string> => {
  if (assets === undefined) return STABLE_STYLESHEET_PATH;
  const cached = resolvedHrefs.get(assets);
  if (cached !== undefined) return cached;
  const href = await readManifest(assets, origin);
  if (href === undefined) return STABLE_STYLESHEET_PATH;
  resolvedHrefs.set(assets, href);
  return href;
};

// /static/* は Worker を通らず、無いファイルは 404 になる。古い HTML が消えた版を参照したときはブラウザー側で切り替える
export const stylesheetLinkTag = (href: string): string =>
  `<link rel="stylesheet" href="${href}" onerror="this.onerror=null;this.href='${STABLE_STYLESHEET_PATH}'">`;
