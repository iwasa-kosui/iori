/** 先読みの後の投稿への操作は、postChangeLog が重ね直す。その範囲より短くする */
const MAX_AGE_MS = 5000;

type EarlyResponse = Readonly<{ response: Promise<Response>; at: number }>;

const responses = new Map<string, EarlyResponse>();

/** 先読みした応答を、画面の最初の読み込みで使えるように残す */
export const keepEarlyResponse = (url: string, response: Promise<Response>, now: number = Date.now()): void => {
  const copy = response.then((res) => res.clone());
  copy.catch(() => {});
  responses.set(url, { response: copy, at: now });
};

const takeEarlyResponse = (url: string, now: number = Date.now()): Promise<Response> | undefined => {
  const early = responses.get(url);
  responses.delete(url);
  return early !== undefined && now - early.at < MAX_AGE_MS ? early.response : undefined;
};

/** 先読みした応答があれば使い、無いか失敗していれば取得する */
export const fetchWithEarly = async (url: string, init?: RequestInit): Promise<Response> =>
  await takeEarlyResponse(url)?.catch(() => undefined) ?? await fetch(url, init);
