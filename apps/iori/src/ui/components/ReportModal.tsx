import { useEffect, useState } from 'hono/jsx';

import { CloseButton } from './CloseButton.tsx';
import {
  checkRowClass,
  dialogClass,
  dialogOverlayClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './styles.ts';

export type ReportCategory = 'spam' | 'offensive' | 'other';

type Props = Readonly<{
  targetLabel: string;
  isOpen: boolean;
  isSubmitting: boolean;
  error?: string;
  onSubmit: (input: { category: ReportCategory; comment: string }) => void;
  onClose: () => void;
}>;

const CATEGORY_OPTIONS: ReadonlyArray<Readonly<{ value: ReportCategory; label: string }>> = [
  { value: 'spam', label: 'スパム' },
  { value: 'offensive', label: '不快・攻撃的な内容' },
  { value: 'other', label: 'その他' },
];

export const ReportModal = ({ targetLabel, isOpen, isSubmitting, error, onSubmit, onClose }: Props) => {
  const [category, setCategory] = useState<ReportCategory | undefined>(undefined);
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setCategory(undefined);
      setComment('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const canSubmit = category !== undefined && !isSubmitting;

  const handleSubmit = () => {
    if (category === undefined || isSubmitting) return;
    onSubmit({ category, comment: comment.trim() });
  };

  return (
    <div class={dialogOverlayClass} onClick={onClose}>
      <div
        role='dialog'
        aria-modal='true'
        aria-labelledby='report-modal-title'
        class={dialogClass}
        onClick={(e) => e.stopPropagation()}
      >
        <div class='mb-3 flex items-center justify-between gap-2'>
          <h2 id='report-modal-title' class='min-w-0 truncate text-lg font-bold text-ink'>
            {`${targetLabel} を通報`}
          </h2>
          <CloseButton onClick={onClose} />
        </div>

        <fieldset class='mb-4' disabled={isSubmitting}>
          <legend class={labelClass}>通報の理由</legend>
          {CATEGORY_OPTIONS.map((option) => (
            <label key={option.value} class={`${checkRowClass} cursor-pointer`}>
              <input
                type='radio'
                name='report-category'
                value={option.value}
                checked={category === option.value}
                onChange={() => setCategory(option.value)}
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        <label class={labelClass} for='report-modal-comment'>コメント（任意）</label>
        <textarea
          id='report-modal-comment'
          value={comment}
          onInput={(e: Event) => setComment((e.target as HTMLTextAreaElement).value)}
          class={`${inputClass} min-h-[120px] resize-none`}
          disabled={isSubmitting}
        />

        {error !== undefined && error !== '' && <p role='alert' class='mt-3 text-sm text-danger'>{error}</p>}

        <div class='mt-4 flex justify-end gap-3'>
          <button type='button' onClick={onClose} class={secondaryButtonClass} disabled={isSubmitting}>
            キャンセル
          </button>
          <button type='button' onClick={handleSubmit} class={primaryButtonClass} disabled={!canSubmit}>
            通報する
          </button>
        </div>
      </div>
    </div>
  );
};
