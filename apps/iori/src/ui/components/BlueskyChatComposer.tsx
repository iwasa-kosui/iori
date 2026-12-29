import { remainingGraphemes, shouldSendOnKey } from '../hooks/blueskyChat.ts';
import { Notice } from './Notice.tsx';
import { inputClass, primaryButtonClass } from './styles.ts';

type Props = Readonly<{
  text: string;
  isSending: boolean;
  canSend: boolean;
  error: string | null;
  remaining?: number;
  notice?: string;
  testId?: string;
  onChange: (text: string) => void;
  onSend: () => void;
}>;

export const BlueskyChatComposer = (
  { text, isSending, canSend, error, remaining = remainingGraphemes(text), notice, testId, onChange, onSend }: Props,
) => {
  return (
    <form
      class='mt-4 space-y-2'
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend();
      }}
    >
      {error !== null && <Notice tone='error'>{error}</Notice>}
      <textarea
        value={text}
        aria-label='メッセージ'
        placeholder='メッセージを入力'
        rows={3}
        readOnly={isSending}
        onInput={(event) => onChange((event.target as HTMLTextAreaElement).value)}
        onKeyDown={(event) => {
          const isComposing = event.isComposing || event.keyCode === 229;
          if (shouldSendOnKey({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, isComposing })) {
            event.preventDefault();
            if (canSend) onSend();
          }
        }}
        class={`${inputClass} resize-none`}
      />
      {notice !== undefined && <p data-testid='chat-composer-notice' class='text-xs text-muted'>{notice}</p>}
      <div class='flex items-center justify-between gap-3'>
        <span
          data-testid={testId ?? 'bluesky-chat-remaining'}
          class={`text-sm ${remaining < 0 ? 'text-danger' : 'text-muted'}`}
        >
          {remaining}
        </span>
        <button
          type='submit'
          disabled={!canSend}
          class={primaryButtonClass}
        >
          {isSending ? '送信中' : '送信'}
        </button>
      </div>
    </form>
  );
};
