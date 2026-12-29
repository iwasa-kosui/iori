/** プロフィールの画像1枚の、保存するまでの変更 */
export type ImageDraft =
  | Readonly<{ kind: 'current' }>
  | Readonly<{ kind: 'selected'; file: File; previewUrl: string }>
  | Readonly<{ kind: 'removal' }>;

/** 直近に選んだファイルの扱い。検査に落ちても選び済みの画像が残るように、変更とは分けて持つ */
export type ImageIntake =
  | Readonly<{ kind: 'idle' }>
  | Readonly<{ kind: 'preparing' }>
  | Readonly<{ kind: 'rejected'; problem: string }>;

export type ImageSlot = Readonly<{ draft: ImageDraft; intake: ImageIntake }>;

const idle: ImageIntake = { kind: 'idle' };

const empty: ImageSlot = { draft: { kind: 'current' }, intake: idle };

const prepare = (slot: ImageSlot): ImageSlot => ({ ...slot, intake: { kind: 'preparing' } });

const select = (file: File, previewUrl: string): ImageSlot => ({
  draft: { kind: 'selected', file, previewUrl },
  intake: idle,
});

const reject = (slot: ImageSlot, problem: string): ImageSlot => ({ ...slot, intake: { kind: 'rejected', problem } });

/** 保存済みの画像が無ければ削除の予定は作らず、選んだ画像の取り消しにする */
const remove = (hasSaved: boolean): ImageSlot => hasSaved ? { draft: { kind: 'removal' }, intake: idle } : empty;

export const ImageSlot = { empty, prepare, select, reject, remove } as const;

export const selectedFileOf = (slot: ImageSlot): File | undefined =>
  slot.draft.kind === 'selected' ? slot.draft.file : undefined;

export const isImageSlotChanged = (slot: ImageSlot): boolean => slot.draft.kind !== 'current';

/** 画面に出す画像。削除の予定なら何も出さない */
export const shownImageUrl = (slot: ImageSlot, savedUrl: string | undefined): string | undefined => {
  switch (slot.draft.kind) {
    case 'current':
      return savedUrl;
    case 'selected':
      return slot.draft.previewUrl;
    case 'removal':
      return undefined;
  }
};

/** 保存で送る内容を、既存のフォームと同じ名前で FormData に入れる */
export const withImageSlots = (
  form: FormData,
  slots: Readonly<{ avatar: ImageSlot; header: ImageSlot }>,
): FormData => {
  const avatar = selectedFileOf(slots.avatar);
  const header = selectedFileOf(slots.header);
  if (avatar !== undefined) form.set('avatar', avatar);
  if (header !== undefined) form.set('header', header);
  if (slots.header.draft.kind === 'removal') form.set('remove_header', 'on');
  return form;
};
