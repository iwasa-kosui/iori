import { useCallback, useState } from 'hono/jsx';

export type UseUIStateReturn = Readonly<{
  // 並びが変わっても同じ投稿を指すように、番号でなく識別子で持つ
  emojiPickerOpenFor: string | null;
  toggleEmojiPicker: (postId: string) => void;
  closeEmojiPicker: () => void;
}>;

export const useUIState = (): UseUIStateReturn => {
  const [emojiPickerOpenFor, setEmojiPickerOpenFor] = useState<string | null>(null);

  const toggleEmojiPicker = useCallback(
    (postId: string) => setEmojiPickerOpenFor((prev) => (prev === postId ? null : postId)),
    [],
  );
  const closeEmojiPicker = useCallback(() => setEmojiPickerOpenFor(null), []);

  return { emojiPickerOpenFor, toggleEmojiPicker, closeEmojiPicker } as const;
};
