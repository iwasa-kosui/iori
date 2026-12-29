import { useState } from 'hono/jsx';

import { Dialog } from '../Dialog.tsx';
import { inputClass, primaryButtonClass, secondaryButtonClass } from '../styles.ts';
import { DESCRIPTION_MAX_LENGTH } from './imageRules.ts';

type Props = Readonly<{
  imageUrl: string;
  description: string;
  onSave: (description: string) => void;
  onClose: () => void;
}>;

export const AltDialog = ({ imageUrl, description, onSave, onClose }: Props) => {
  const [draft, setDraft] = useState(description);
  const save = () => {
    onSave(draft);
    onClose();
  };
  return (
    <Dialog
      label='代替テキスト'
      onClose={onClose}
      class='max-h-[calc(100dvh-32px)] w-[min(440px,calc(100vw-32px))] overflow-y-auto rounded-dialog p-5'
    >
      <h2 class='text-base font-bold text-ink'>代替テキスト</h2>
      <img src={imageUrl} alt='' class='my-3 max-h-60 min-h-0 w-full rounded-xl bg-field object-contain' />
      <textarea
        value={draft}
        rows={3}
        maxLength={DESCRIPTION_MAX_LENGTH}
        aria-label='代替テキスト'
        onInput={(event: Event) => setDraft((event.target as HTMLTextAreaElement).value)}
        onKeyDown={(event: KeyboardEvent) => {
          if (!(event.metaKey || event.ctrlKey) || event.key !== 'Enter') return;
          event.preventDefault();
          save();
        }}
        class={`${inputClass} flex-shrink-0 resize-none`}
      />
      <p class='pt-1 text-right text-[13px] tabular-nums text-muted'>{draft.length} / {DESCRIPTION_MAX_LENGTH}</p>
      <div class='flex justify-end gap-2 pt-2'>
        <button type='button' onClick={onClose} class={secondaryButtonClass}>キャンセル</button>
        <button type='button' onClick={save} class={primaryButtonClass}>保存</button>
      </div>
    </Dialog>
  );
};
