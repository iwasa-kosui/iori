/** 保存していない文章。保存済みの値と同じになった項目は持たない */
export type TextDrafts<K extends string> = Readonly<Partial<Record<K, string>>>;

const normalize = (value: string | null | undefined): string => (value ?? '').replaceAll('\r\n', '\n');

const without = <K extends string>(drafts: TextDrafts<K>, key: K): TextDrafts<K> => {
  const { [key]: _removed, ...rest } = drafts;
  return rest as TextDrafts<K>;
};

const empty = <K extends string>(): TextDrafts<K> => ({}) as TextDrafts<K>;

type Values<K extends string> = Readonly<Partial<Record<K, string | null>>>;

/** 送信中の値があるときは、保存済みの値と同じでも、送信中の値と違えば残す */
const edit = <K extends string>(
  drafts: TextDrafts<K>,
  key: K,
  saved: string | null | undefined,
  value: string,
  sending?: Values<K>,
): TextDrafts<K> =>
  normalize(saved) === normalize(value) && (sending === undefined || normalize(sending[key]) === normalize(value))
    ? without(drafts, key)
    : { ...drafts, [key]: value };

/** 保存済みの値か、送信中の値と違う項目だけを返す */
const unsaved = <K extends string>(
  drafts: TextDrafts<K>,
  saved: Values<K>,
  sending: Values<K> | undefined,
): TextDrafts<K> => {
  const keys = Object.keys(drafts) as K[];
  return keys.reduce(
    (result, key) => edit(result, key, saved[key], drafts[key]!, sending),
    drafts,
  );
};

/** 保存できた項目を外す。送信中に書き足した項目は残す */
const settle = <K extends string>(drafts: TextDrafts<K>, sent: Readonly<Partial<Record<K, string>>>): TextDrafts<K> =>
  (Object.keys(drafts) as K[])
    .filter((key) => normalize(drafts[key]) === normalize(sent[key]))
    .reduce(without, drafts);

const isEmpty = <K extends string>(drafts: TextDrafts<K>): boolean => Object.keys(drafts).length === 0;

export const TextDrafts = { empty, edit, unsaved, settle, isEmpty } as const;
