import { CLIENT_BUILD_PATH } from '../../clientBuild.ts';

const CHECK_INTERVAL_MS = 10 * 60 * 1000;

type FetchedBuild = Readonly<{ kind: 'unreachable' }> | Readonly<{ kind: 'reached'; version: string | undefined }>;

const versionOf = (body: unknown): string | undefined =>
  typeof body === 'object' && body !== null && 'version' in body && typeof body.version === 'string'
    ? body.version
    : undefined;

/** 通信断と、配備で消えたファイルの 404 を見分けるのにも使う */
export const fetchClientBuild = async (): Promise<FetchedBuild> => {
  let response: Response;
  try {
    response = await fetch(CLIENT_BUILD_PATH, { cache: 'no-store' });
  } catch {
    return { kind: 'unreachable' };
  }
  const version = response.ok ? versionOf(await response.json().catch(() => undefined)) : undefined;
  return { kind: 'reached', version };
};

export const createBuildCheck = (
  { loadedVersion, onNewBuild, now = () => Date.now() }: Readonly<{
    loadedVersion: string | undefined;
    onNewBuild: () => void;
    now?: () => number;
  }>,
) => {
  let checkedAt = now();
  return async (): Promise<void> => {
    if (loadedVersion === undefined || now() - checkedAt < CHECK_INTERVAL_MS) return;
    checkedAt = now();
    const build = await fetchClientBuild();
    if (build.kind === 'reached' && build.version !== undefined && build.version !== loadedVersion) onNewBuild();
  };
};
