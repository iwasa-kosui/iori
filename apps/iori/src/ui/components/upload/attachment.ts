export type UploadedRef = Readonly<{ id: string; url: string }>;

type Base = Readonly<{ key: string; previewUrl: string; description: string }>;

export type Attachment =
  | (Base & Readonly<{ kind: 'uploading'; file: File }>)
  | (Base & Readonly<{ kind: 'failed'; file: File; reason: string }>)
  | (Base & Readonly<{ kind: 'uploaded'; media: UploadedRef; savedDescription: string }>);

export type Attachments = Readonly<{
  items: readonly Attachment[];
  problems: readonly string[];
}>;

export type Selection = Readonly<{
  accepted: readonly File[];
  problems: readonly string[];
}>;

/** 選んだファイルのうち、追加できるものと、できない理由を分ける */
export const planSelection = (
  files: readonly File[],
  slotsLeft: number,
  max: number,
  problemOf: (file: File) => string | undefined,
): Selection => {
  const checked = files.map((file) => ({ file, problem: problemOf(file) }));
  const acceptable = checked.filter((entry) => entry.problem === undefined).map((entry) => entry.file);
  const rejected = checked.flatMap((entry) => entry.problem === undefined ? [] : [entry.problem]);
  const overflow = acceptable.length - slotsLeft;
  return {
    accepted: acceptable.slice(0, slotsLeft),
    problems: overflow > 0 ? [...rejected, `画像は${max}枚までです。${overflow}枚は追加しませんでした。`] : rejected,
  };
};

const empty: Attachments = { items: [], problems: [] };

const update = (state: Attachments, key: string, change: (item: Attachment) => Attachment): Attachments => ({
  ...state,
  items: state.items.map((item) => item.key === key ? change(item) : item),
});

const add = (
  state: Attachments,
  added: ReadonlyArray<Readonly<{ key: string; file: File; previewUrl: string }>>,
  problems: readonly string[],
): Attachments => ({
  items: [
    ...state.items,
    ...added.map((entry): Attachment => ({ ...entry, kind: 'uploading', description: '' })),
  ],
  problems,
});

const succeed = (state: Attachments, key: string, media: UploadedRef): Attachments =>
  update(state, key, (item) =>
    item.kind !== 'uploading'
      ? item
      : {
        kind: 'uploaded',
        key,
        previewUrl: item.previewUrl,
        description: item.description,
        media,
        savedDescription: '',
      });

const fail = (state: Attachments, key: string, reason: string): Attachments =>
  update(state, key, (item) => item.kind !== 'uploading' ? item : { ...item, kind: 'failed', reason });

const retry = (state: Attachments, key: string): Attachments =>
  update(state, key, (item) =>
    item.kind !== 'failed'
      ? item
      : {
        kind: 'uploading',
        key,
        file: item.file,
        previewUrl: item.previewUrl,
        description: item.description,
      });

const remove = (state: Attachments, key: string): Attachments => ({
  items: state.items.filter((item) => item.key !== key),
  problems: [],
});

const describe = (state: Attachments, key: string, description: string): Attachments =>
  update(state, key, (item) => ({ ...item, description }));

const markDescriptionSaved = (state: Attachments, mediaId: string, savedDescription: string): Attachments => ({
  ...state,
  items: state.items.map((item) =>
    item.kind === 'uploaded' && item.media.id === mediaId ? { ...item, savedDescription } : item
  ),
});

export const Attachments = { empty, add, succeed, fail, retry, remove, describe, markDescriptionSaved } as const;

export const uploadedMediaOf = (state: Attachments) =>
  state.items.flatMap((item) =>
    item.kind === 'uploaded'
      ? [{
        id: item.media.id,
        url: item.media.url,
        description: item.description,
        savedDescription: item.savedDescription,
      }]
      : []
  );

/** 投稿できないときは、その理由を返す */
export const attachmentBlockReason = (state: Attachments): string | undefined => {
  if (state.items.some((item) => item.kind === 'uploading')) return '画像のアップロードが終わると投稿できます。';
  if (state.items.some((item) => item.kind === 'failed')) return '失敗した画像を再試行するか、外してください。';
  return undefined;
};
