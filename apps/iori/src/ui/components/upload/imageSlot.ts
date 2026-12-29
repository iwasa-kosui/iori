type Picked = Readonly<{ file: File; previewUrl: string }>;

/** プロフィールの画像1枚の、保存までの状態 */
export type ImageSlot =
  | Readonly<{ kind: 'current' }>
  | Readonly<{ kind: 'invalid'; problem: string }>
  | (Picked & Readonly<{ kind: 'selected' }>)
  | (Picked & Readonly<{ kind: 'uploading' }>)
  | (Picked & Readonly<{ kind: 'failed'; reason: string }>)
  | Readonly<{ kind: 'removal' }>;

const current: ImageSlot = { kind: 'current' };

const pick = (file: File, previewUrl: string): ImageSlot => ({ kind: 'selected', file, previewUrl });

const reject = (problem: string): ImageSlot => ({ kind: 'invalid', problem });

const remove = (): ImageSlot => ({ kind: 'removal' });

const upload = (slot: ImageSlot): ImageSlot =>
  slot.kind === 'selected' || slot.kind === 'failed'
    ? { kind: 'uploading', file: slot.file, previewUrl: slot.previewUrl }
    : slot;

const fail = (slot: ImageSlot, reason: string): ImageSlot =>
  slot.kind === 'uploading' ? { ...slot, kind: 'failed', reason } : slot;

export const ImageSlot = { current, pick, reject, remove, upload, fail } as const;

export const selectedFileOf = (slot: ImageSlot): File | undefined =>
  slot.kind === 'selected' || slot.kind === 'uploading' || slot.kind === 'failed' ? slot.file : undefined;

export const isImageSlotChanged = (slot: ImageSlot): boolean => slot.kind !== 'current' && slot.kind !== 'invalid';

/** 画面に出す画像。削除予定なら何も出さない */
export const shownImageUrl = (slot: ImageSlot, currentUrl: string | undefined): string | undefined => {
  switch (slot.kind) {
    case 'current':
    case 'invalid':
      return currentUrl;
    case 'removal':
      return undefined;
    default:
      return slot.previewUrl;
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
  if (slots.header.kind === 'removal') form.set('remove_header', 'on');
  return form;
};
