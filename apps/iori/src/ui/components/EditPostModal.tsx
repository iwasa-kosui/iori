import type { Status } from '../../adaptor/mastodon/entities.ts';
import { canSendEdit, type EditLoadState, hasEditableImages } from '../hooks/editDialog.ts';
import { blueskyEditNotice } from './blueskyCrosspostMark.ts';
import { MarkdownEditor } from './MarkdownEditor.tsx';
import { ReplyDialogShell } from './ReplyDialogShell.tsx';
import { checkRowClass, inputClass } from './styles.ts';

export const EDIT_UNCHANGEABLE_NOTICE = '画像・引用先・公開範囲・送り先は変更できません';

type Props = Readonly<{
  target: Status;
  loadState: EditLoadState;
  content: string;
  cw: string;
  sensitive: boolean;
  isSending: boolean;
  errorText: string | undefined;
  onClose: () => void;
  onSubmit: () => void;
  onContentChange: (content: string) => void;
  onCwChange: (cw: string) => void;
  onSensitiveChange: (sensitive: boolean) => void;
}>;

export const EditPostModal = ({
  target,
  loadState,
  content,
  cw,
  sensitive,
  isSending,
  errorText,
  onClose,
  onSubmit,
  onContentChange,
  onCwChange,
  onSensitiveChange,
}: Props) => {
  const hasImages = hasEditableImages(target);
  const canSubmit = canSendEdit(content, hasImages, loadState, isSending);
  const hasCw = cw.trim() !== '';
  const blueskyNotice = blueskyEditNotice(target);

  return (
    <ReplyDialogShell
      title='投稿を編集'
      submitLabel='保存'
      onClose={onClose}
      onSubmit={() => {
        if (canSubmit) onSubmit();
      }}
      isSending={isSending}
      canSubmit={canSubmit}
      errorText={errorText}
    >
      {loadState === 'loading'
        ? <p role='status' class='py-6 text-sm text-muted'>読み込み中...</p>
        : loadState === 'failed'
        ? null
        : (
          <>
            <input
              type='text'
              name='spoiler_text'
              value={cw}
              onInput={(e) => onCwChange((e.target as HTMLInputElement).value)}
              placeholder='注意書き（CW）'
              aria-label='注意書き（CW）'
              disabled={isSending}
              class={`${inputClass} mb-2`}
            />
            <MarkdownEditor
              value={content}
              onChange={onContentChange}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  if (canSubmit) onSubmit();
                }
              }}
              placeholder='本文（⌘+Enter で保存）'
              minHeight='150px'
              disabled={isSending}
            />
            {hasImages && (
              <label class={`${checkRowClass} cursor-pointer`}>
                <input
                  type='checkbox'
                  checked={sensitive || hasCw}
                  disabled={hasCw || isSending}
                  onChange={(e) => onSensitiveChange((e.target as HTMLInputElement).checked)}
                />
                画像をセンシティブにする
              </label>
            )}
            <p class='mt-2 text-xs text-muted'>{EDIT_UNCHANGEABLE_NOTICE}</p>
            {blueskyNotice !== undefined && <p role='note' class='mt-1 text-xs text-muted'>{blueskyNotice}</p>}
          </>
        )}
    </ReplyDialogShell>
  );
};
