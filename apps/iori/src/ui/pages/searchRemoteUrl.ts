const httpsUrlPattern = /^https:\/\/\S+$/i;

export const remoteSearchUrl = (q: string, ownHost: string): string | undefined => {
  const trimmed = q.trim();
  if (!httpsUrlPattern.test(trimmed) || !URL.canParse(trimmed)) {
    return undefined;
  }
  const url = new URL(trimmed);
  if (url.username !== '' || url.password !== '') {
    return undefined;
  }
  return url.host.toLowerCase() === ownHost.toLowerCase() ? undefined : trimmed;
};

/** 検索の結果を残したのに、相手のサーバーからの取り込みが終わっていない URL */
export const unimportedUrl = (
  searchedQuery: string,
  result: RemoteImportResult | undefined,
  ownHost: string,
): string | undefined => result === undefined ? remoteSearchUrl(searchedQuery, ownHost) : undefined;

export type RemoteImportResult = Readonly<{ kind: 'failed' }> | Readonly<{ kind: 'loaded'; count: number }>;

export const isRemoteImportFailure = (result: RemoteImportResult | undefined): boolean =>
  result !== undefined && (result.kind === 'failed' || result.count === 0);
