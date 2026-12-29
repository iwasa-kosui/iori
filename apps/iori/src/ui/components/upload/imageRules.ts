import { UPLOAD_IMAGE_MAX_BYTES, type UploadImageMimeType } from '../../../domain/image/uploadImage.ts';

const ACCEPTED_TYPES: ReadonlySet<string> = new Set<UploadImageMimeType>([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

export const ACCEPT_ATTRIBUTE = [...ACCEPTED_TYPES].join(',');

type FileFacts = Readonly<{ name: string; type: string; size: number }>;

// JPEG、PNG、WebP は送る前に縮小するので、容量はアニメーションを保って送る GIF だけを確かめる
export const attachmentProblem = (file: FileFacts): string | undefined => {
  if (!ACCEPTED_TYPES.has(file.type)) {
    return `「${file.name}」は追加できません。JPEG、PNG、GIF、WebP の画像を選択してください。`;
  }
  if (file.type === 'image/gif' && file.size > UPLOAD_IMAGE_MAX_BYTES) {
    return `「${file.name}」は追加できません。GIF は 5MB 以下の画像を選択してください。`;
  }
  return undefined;
};
