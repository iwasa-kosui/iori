import { remainingGraphemes, shouldSendOnKey } from '../hooks/blueskyChat.ts';
import { Notice } from './Notice.tsx';
import { cardClass, primaryButtonClass } from './styles.ts';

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
      class={`chat-composer ${cardClass} p-2`}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSend();
      }}
    >
      {error !== null && <Notice tone='error' class='px-2 pb-2'>{error}</Notice>}
      <div class='flex items-end gap-2'>
        <textarea
          value={text}
          aria-label='メッセージ'
          placeholder='メッセージを入力'
          rows={1}
          readOnly={isSending}
          onInput={(event) => onChange((event.target as HTMLTextAreaElement).value)}
          onKeyDown={(event) => {
            const isComposing = event.isComposing || event.keyCode === 229;
            if (shouldSendOnKey({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, isComposing })) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
          class='max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-transparent bg-field px-3 py-[9px] text-[16px] leading-[1.5] text-ink placeholder-muted outline-none [field-sizing:content] focus:border-accent'
        />
        <button type='submit' disabled={!canSend} class={`${primaryButtonClass} !h-11`}>
          {isSending ? '送信中' : '送信'}
        </button>
      </div>
      <div class='flex items-start justify-between gap-3 px-2 pt-1.5 text-xs text-muted'>
        {notice === undefined ? <span /> : <span data-testid='chat-composer-notice'>{notice}</span>}
        <span
          data-testid={testId ?? 'bluesky-chat-remaining'}
          class={`flex-shrink-0 tabular-nums ${remaining < 0 ? 'font-bold text-danger' : ''}`}
        >
          {remaining}
        </span>
      </div>
    </form>
  );
};
