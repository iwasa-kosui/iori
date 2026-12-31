const MAX_AGE_MS = 5000;

type EarlyResponse = Readonly<{ response: Promise<Response>; at: number }>;

type EarlyResponses = Readonly<{
  byUrl: ReadonlyMap<string, EarlyResponse>;
  /** 応答を待っている、投稿への操作の数 */
  sending: number;
}>;

/** 操作の前や途中に取得した一覧には、操作の結果が入っていないことがある */
const EarlyResponses = {
  none: { byUrl: new Map(), sending: 0 } as EarlyResponses,
  keep: (state: EarlyResponses, url: string, early: EarlyResponse): EarlyResponses =>
    state.sending > 0 ? state : { ...state, byUrl: new Map([...state.byUrl, [url, early]]) },
  drop: (state: EarlyResponses, url: string): EarlyResponses => ({
    ...state,
    byUrl: new Map([...state.byUrl].filter(([key]) => key !== url)),
  }),
  startSending: ({ sending }: EarlyResponses): EarlyResponses => ({ byUrl: new Map(), sending: sending + 1 }),
  finishSending: (state: EarlyResponses): EarlyResponses => ({ ...state, sending: state.sending - 1 }),
} as const;

let responses = EarlyResponses.none;

/** 先読みした応答を、画面の最初の読み込みで使えるように残す */
export const keepEarlyResponse = (url: string, response: Promise<Response>, now: number = Date.now()): void => {
  const copy = response.then((res) => res.clone());
  copy.catch(() => {});
  responses = EarlyResponses.keep(responses, url, { response: copy, at: now });
};

const takeEarlyResponse = (url: string, now: number = Date.now()): Promise<Response> | undefined => {
  const early = responses.byUrl.get(url);
  responses = EarlyResponses.drop(responses, url);
  return early !== undefined && now - early.at < MAX_AGE_MS ? early.response : undefined;
};

/** 先読みした応答があれば使い、無いか失敗していれば取得する */
export const fetchWithEarly = async (url: string, init?: RequestInit): Promise<Response> =>
  await takeEarlyResponse(url)?.catch(() => undefined) ?? await fetch(url, init);

/** 投稿への操作を送る。残した先読みは使わない */
export const sendPostAction = async (url: string, init: RequestInit): Promise<Response> => {
  responses = EarlyResponses.startSending(responses);
  try {
    return await fetch(url, init);
  } finally {
    responses = EarlyResponses.finishSending(responses);
  }
};
