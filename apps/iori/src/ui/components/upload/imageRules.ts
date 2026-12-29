import { UPLOAD_IMAGE_MAX_BYTES, type UploadImageMimeType } from '../../../domain/image/uploadImage.ts';
import type { FileProblem } from './attachment.ts';

const ACCEPTED_TYPES: ReadonlySet<string> = new Set<UploadImageMimeType>([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

export const ACCEPT_ATTRIBUTE = [...ACCEPTED_TYPES].join(',');

export const DESCRIPTION_MAX_LENGTH = 1500;

export const GIF_MAX_BYTES = UPLOAD_IMAGE_MAX_BYTES;

type FileFacts = Readonly<{ type: string; size: number }>;

// JPEG、PNG、WebP は送る前に縮小するので、容量はアニメーションを保って送る GIF だけを確かめる
export const attachmentProblem = (file: FileFacts, gifMaxBytes: number = GIF_MAX_BYTES): FileProblem | undefined => {
  if (!ACCEPTED_TYPES.has(file.type)) return 'unsupportedType';
  if (file.type === 'image/gif' && file.size > gifMaxBytes) return 'tooLarge';
  return undefined;
};
