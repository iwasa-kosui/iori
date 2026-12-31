import { Instant } from '../../domain/instant/instant.ts';

export const publishedAtOf = (
  object: Readonly<{ published?: Readonly<{ epochMilliseconds: number }> | null }>,
): Instant | undefined => {
  const parsed = Instant.parse(object.published?.epochMilliseconds);
  return parsed.ok ? parsed.val : undefined;
};
