import type { Visibility } from '../../domain/post/visibility.ts';
import { CompactSelect, GlobeIcon } from './CompactSelect.tsx';
import { isWiderThan, type PostVisibility } from './postVisibility.ts';
import { SegmentedRadio } from './Segmented.tsx';

type Props = Readonly<{
  value: PostVisibility;
  onChange: (value: PostVisibility) => void;
  name: string;
  id?: string;
  disabled?: boolean;
  maxVisibility?: Visibility;
  /** radios: 設定画面向けに選択肢と説明を並べる。compact: 投稿欄のツールバー向けの小さなセレクト */
  variant?: 'radios' | 'compact';
}>;

const options: ReadonlyArray<Readonly<{ value: PostVisibility; label: string; description: string }>> = [
  { value: 'public', label: '公開', description: 'だれでも見られ、公開タイムラインにも出ます' },
  { value: 'unlisted', label: '未収載', description: 'だれでも見られますが、公開タイムラインには出ません' },
  { value: 'private', label: 'フォロワー限定', description: 'フォロワーだけが見られます' },
];

export const PostVisibilitySelect = (
  { value, onChange, name, id, disabled = false, maxVisibility, variant = 'radios' }: Props,
) => {
  const descriptionId = `${id ?? name}-description`;
  const selected = options.find((option) => option.value === value);
  const isOptionDisabled = (option: PostVisibility): boolean =>
    maxVisibility !== undefined && isWiderThan(option, maxVisibility);
  if (variant === 'compact') {
    return (
      <>
        <CompactSelect
          value={value}
          options={options.map((option) => ({
            value: option.value,
            label: option.label,
            disabled: isOptionDisabled(option.value),
          }))}
          onChange={onChange}
          name={name}
          id={id}
          ariaLabel='公開範囲'
          title={selected?.description}
          describedBy={descriptionId}
          icon={<GlobeIcon />}
          disabled={disabled}
        />
        <span id={descriptionId} class='sr-only'>{selected?.description}</span>
      </>
    );
  }
  return (
    <div class='flex flex-col items-start gap-1 sm:items-end'>
      <SegmentedRadio
        name={name}
        label='公開範囲'
        value={value}
        options={options.map((option) => ({
          value: option.value,
          label: option.label,
          title: option.description,
          disabled: isOptionDisabled(option.value),
        }))}
        onChange={onChange}
        describedBy={descriptionId}
        disabled={disabled}
      />
      {/* 公開とフォロワー限定は名前で分かるので、未収載だけ説明を見せる */}
      <p id={descriptionId} class={value === 'unlisted' ? 'text-xs text-muted' : 'sr-only'}>
        {selected?.description}
      </p>
    </div>
  );
};
