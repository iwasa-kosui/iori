import { useEffect, useId, useState } from 'hono/jsx';

import { useMentionSuggestions } from '../hooks/useMentionSuggestions.ts';
import { shouldResetPreview } from './markdownEditorPreview.ts';
import { mentionOptionId, MentionSuggestionList } from './MentionSuggestionList.tsx';
import { inputClass, postContentClass } from './styles.ts';

type TabMode = 'markdown' | 'preview';

type Props = Readonly<{
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  placeholder?: string;
  minHeight?: string;
  disabled?: boolean;
  readOnly?: boolean;
  name?: string;
  /** 外側の枠の中に置くときは、自分の枠線を持たない */
  bare?: boolean;
  /** 入力した行数に合わせて高さを伸ばす */
  autoGrow?: boolean;
}>;

export const MarkdownEditor = ({
  value,
  onChange,
  onKeyDown,
  placeholder = '本文を入力',
  minHeight = '150px',
  disabled = false,
  readOnly = false,
  name,
  bare = false,
  autoGrow = false,
}: Props) => {
  const [activeTab, setActiveTab] = useState<TabMode>('markdown');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const mention = useMentionSuggestions({ value, onChange });
  const mentionListId = `mention-list-${useId()}`;

  useEffect(() => {
    const textarea = mention.textareaRef.current;
    if (!autoGrow || textarea === null) return;
    textarea.style.height = 'auto';
    // 空なら auto の高さと同じ。測ると、画面全体の配置を計算し直す
    if (value !== '') textarea.style.height = `${textarea.scrollHeight}px`;
  }, [autoGrow, value, activeTab]);

  const boxClass = bare
    ? 'block w-full resize-none border-0 bg-transparent py-[9px] pr-20 text-[16px] leading-[1.6] text-ink placeholder-muted focus-visible:outline-none'
    : `${inputClass} resize-none pb-11`;
  // 自動で伸ばすときに style を渡すと、再描画のたびに調整した高さが消える
  const boxStyle = autoGrow ? undefined : { minHeight };

  useEffect(() => {
    if (!shouldResetPreview(value)) return;
    setActiveTab('markdown');
    setPreviewHtml('');
    setPreviewError('');
  }, [value]);

  const fetchPreview = async (markdown: string) => {
    if (!markdown.trim()) {
      setPreviewHtml('');
      setPreviewError('');
      return;
    }
    setIsLoadingPreview(true);
    try {
      const res = await fetch('/api/iori/v1/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markdown }),
      });
      if (!res.ok) {
        setPreviewHtml('');
        setPreviewError(`プレビューを表示できませんでした（${res.status}）`);
        return;
      }
      const data = await res.json();
      if (data.html) {
        setPreviewHtml(data.html);
        setPreviewError('');
      }
    } catch (error) {
      console.error('Failed to fetch preview:', error);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleTabChange = (tab: TabMode) => {
    mention.close();
    setActiveTab(tab);
    if (tab === 'preview') {
      fetchPreview(value);
    }
  };

  const handleInput = (e: Event) => {
    const target = e.target as HTMLTextAreaElement;
    onChange(target.value);
    mention.refresh(target);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (mention.handleKeyDown(e)) return;
    onKeyDown?.(e);
  };

  const handleCaretMove = (e: Event) => {
    mention.refresh(e.target as HTMLTextAreaElement);
  };

  return (
    <div class='flex flex-col flex-1 min-h-0'>
      {/* Content Area */}
      <div class='relative flex-1 min-h-0'>
        {activeTab === 'markdown'
          ? (
            <textarea
              ref={mention.textareaRef}
              name={name}
              placeholder={placeholder}
              required={!!name}
              value={value}
              onInput={handleInput}
              onKeyDown={handleKeyDown}
              onKeyUp={(e: KeyboardEvent) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
                  handleCaretMove(e);
                }
              }}
              onClick={handleCaretMove}
              onBlur={mention.close}
              role='combobox'
              aria-autocomplete='list'
              aria-expanded={mention.isOpen}
              aria-controls={mentionListId}
              aria-activedescendant={mention.isOpen ? mentionOptionId(mentionListId, mention.activeIndex) : undefined}
              disabled={disabled}
              readOnly={readOnly}
              rows={2}
              class={`${boxClass} ${autoGrow ? 'min-h-[52px] overflow-hidden' : 'h-full'}`}
              style={boxStyle}
            />
          )
          : (
            <div
              class={bare
                ? 'min-h-[52px] flex-1 overflow-y-auto py-[9px] pr-20 text-[16px]'
                : 'h-full overflow-y-auto rounded-xl border border-line px-[13px] py-[10px] pb-11'}
              style={boxStyle}
            >
              {isLoadingPreview
                ? (
                  <p class='text-muted'>
                    プレビューを読み込んでいます...
                  </p>
                )
                : previewError
                ? (
                  <p class='text-danger'>
                    {previewError}
                  </p>
                )
                : previewHtml
                ? (
                  <div
                    class={postContentClass}
                    dangerouslySetInnerHTML={{ __html: previewHtml }}
                  />
                )
                : (
                  <p class='text-muted'>
                    プレビューする内容がありません
                  </p>
                )}
            </div>
          )}
        {activeTab === 'markdown' && mention.isOpen && (
          <MentionSuggestionList
            id={mentionListId}
            accounts={mention.accounts}
            activeIndex={mention.activeIndex}
            position={mention.position}
            onSelect={mention.select}
            onHover={mention.setActiveIndex}
          />
        )}
        <button
          type='button'
          aria-pressed={activeTab === 'preview'}
          onClick={() => handleTabChange(activeTab === 'preview' ? 'markdown' : 'preview')}
          class={`absolute min-h-10 px-2 text-xs text-muted touch:min-h-11 hover:text-ink ${
            bare ? '-right-2 top-0.5' : 'bottom-1 right-1'
          }`}
        >
          {activeTab === 'preview' ? '編集に戻る' : 'プレビュー'}
        </button>
      </div>

      {/* Hidden input for form submission when in preview mode */}
      {activeTab === 'preview' && name && <input type='hidden' name={name} value={value} />}
    </div>
  );
};
