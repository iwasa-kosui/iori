export type UploadedRef = Readonly<{ id: string; url: string }>;

type Base = Readonly<{ key: string; previewUrl: string; description: string }>;

export type UploadFailure = 'rejected' | 'unreachable';

export type Attachment =
  | (Base & Readonly<{ kind: 'uploading'; file: File }>)
  | (Base & Readonly<{ kind: 'failed'; file: File; failure: UploadFailure }>)
  | (Base & Readonly<{ kind: 'uploaded'; media: UploadedRef; savedDescription: string }>);

export type FileProblem = 'unsupportedType' | 'tooLarge';

export type SelectionNotice =
  | Readonly<{ kind: 'none' }>
  | Readonly<{ kind: 'rejected'; fileName: string; problem: FileProblem }>
  | Readonly<{ kind: 'overLimit'; skipped: number }>
  | Readonly<{ kind: 'several' }>;

export type Attachments = Readonly<{
  items: readonly Attachment[];
  notice: SelectionNotice;
}>;

export type AttachmentLimits = Readonly<{ max: number; gifMaxBytes: number }>;

export type Selection = Readonly<{
  accepted: readonly File[];
  notice: SelectionNotice;
}>;

const none: SelectionNotice = { kind: 'none' };

/** 選んだファイルのうち、追加できるものと、できない理由を分ける */
export const planSelection = (
  files: readonly File[],
  slotsLeft: number,
  problemOf: (file: File) => FileProblem | undefined,
): Selection => {
  const checked = files.map((file) => ({ file, problem: problemOf(file) }));
  const acceptable = checked.filter((entry) => entry.problem === undefined).map((entry) => entry.file);
  const rejected = checked.flatMap(({ file, problem }) =>
    problem === undefined ? [] : [{ fileName: file.name, problem }]
  );
  const skipped = Math.max(0, acceptable.length - slotsLeft);
  const accepted = acceptable.slice(0, slotsLeft);
  const [first] = rejected;
  if (first === undefined) {
    return { accepted, notice: skipped === 0 ? none : { kind: 'overLimit', skipped } };
  }
  return {
    accepted,
    notice: rejected.length === 1 && skipped === 0 ? { kind: 'rejected', ...first } : { kind: 'several' },
  };
};

export const selectionMessage = (notice: SelectionNotice, limits: AttachmentLimits): string | undefined => {
  switch (notice.kind) {
    case 'none':
      return undefined;
    case 'overLimit':
      return `画像は${limits.max}枚までのため、${notice.skipped}枚は追加していません。`;
    case 'several':
      return `追加できるのはJPEG、PNG、GIF、WebPの画像で、${limits.max}枚までです。`;
    case 'rejected':
      return notice.problem === 'unsupportedType'
        ? `「${notice.fileName}」はJPEG、PNG、GIF、WebPではないため追加できません。`
        : `「${notice.fileName}」は${Math.round(limits.gifMaxBytes / 1_000_000)}MBを超えるGIFのため追加できません。`;
  }
};

const empty: Attachments = { items: [], notice: none };

const update = (state: Attachments, key: string, change: (item: Attachment) => Attachment): Attachments => ({
  ...state,
  items: state.items.map((item) => item.key === key ? change(item) : item),
});

const add = (
  state: Attachments,
  added: ReadonlyArray<Readonly<{ key: string; file: File; previewUrl: string }>>,
  notice: SelectionNotice,
): Attachments => ({
  items: [
    ...state.items,
    ...added.map((entry): Attachment => ({ ...entry, kind: 'uploading', description: '' })),
  ],
  notice,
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

const fail = (state: Attachments, key: string, failure: UploadFailure): Attachments =>
  update(state, key, (item) => item.kind !== 'uploading' ? item : { ...item, kind: 'failed', failure });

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
  notice: none,
});

const describe = (state: Attachments, key: string, description: string): Attachments =>
  update(state, key, (item) => ({ ...item, description: description.trim() }));

const markDescriptionSaved = (state: Attachments, mediaId: string, savedDescription: string): Attachments => ({
  ...state,
  items: state.items.map((item) =>
    item.kind === 'uploaded' && item.media.id === mediaId ? { ...item, savedDescription } : item
  ),
});

const releasedPreviewUrls = (before: Attachments, after: Attachments): readonly string[] => {
  const inUse = new Set(after.items.map((item) => item.previewUrl));
  return before.items.map((item) => item.previewUrl).filter((url) => !inUse.has(url));
};

export const Attachments = {
  empty,
  add,
  succeed,
  fail,
  retry,
  remove,
  describe,
  markDescriptionSaved,
  releasedPreviewUrls,
} as const;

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
  if (state.items.some((item) => item.kind === 'failed' && item.failure === 'unreachable')) {
    return '失敗した画像を再試行するか、外してください。';
  }
  if (state.items.some((item) => item.kind === 'failed')) return '使用できない画像を外してください。';
  return undefined;
};
