import type { Child } from 'hono/jsx';

export type CompactSelectOption<T extends string> = Readonly<{
  value: T;
  label: string;
  disabled?: boolean;
}>;

type Props<T extends string> = Readonly<{
  value: T;
  options: ReadonlyArray<CompactSelectOption<T>>;
  onChange: (value: T) => void;
  name: string;
  ariaLabel: string;
  icon: Child;
  id?: string;
  title?: string;
  describedBy?: string;
  disabled?: boolean;
}>;

/**
 * 投稿欄のツールバーに並べる、アイコン付きの小さなセレクト。
 * ラジオボタンを横に並べるより場所を取らず、スマートフォンではネイティブのピッカーが開く。
 */
export const CompactSelect = <T extends string>({
  value,
  options,
  onChange,
  name,
  ariaLabel,
  icon,
  id,
  title,
  describedBy,
  disabled = false,
}: Props<T>) => (
  <span
    class={`relative inline-flex h-10 min-w-10 items-center gap-1 rounded-xl px-1.5 text-[14px] md:gap-1.5 md:px-2.5 text-muted touch:h-11 ${
      disabled ? 'opacity-50' : 'hover:bg-field hover:text-ink'
    }`}
  >
    <span aria-hidden='true' class='pointer-events-none flex items-center'>{icon}</span>
    <select
      id={id}
      name={name}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      title={title}
      value={value}
      disabled={disabled}
      onChange={(e: Event) => {
        const next = options.find((option) => option.value === (e.target as HTMLSelectElement).value);
        if (next !== undefined) onChange(next.value);
      }}
      class={`h-full appearance-none bg-transparent [field-sizing:content] ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value} selected={option.value === value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  </span>
);

export const GlobeIcon = () => (
  <svg class='h-[18px] w-[18px]' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
    <path
      stroke-linecap='round'
      stroke-linejoin='round'
      stroke-width='2'
      d='M12 21a9 9 0 100-18 9 9 0 000 18zm0 0c2.5-2.5 3.5-5.5 3.5-9S14.5 5.5 12 3m0 18c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3M3.5 9h17M3.5 15h17'
    />
  </svg>
);

export const EyeOffIcon = () => (
  <svg aria-hidden='true' class='h-[18px] w-[18px]' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
    <path
      stroke-linecap='round'
      stroke-linejoin='round'
      stroke-width='2'
      d='M3 3l18 18M10 5.2a9 9 0 012-.2c5 0 8.5 4.5 9.5 7a13 13 0 01-2.6 3.7M6.5 6.7A13 13 0 002.5 12c1 2.5 4.5 7 9.5 7a9 9 0 004.3-1.1M9.9 9.9a3 3 0 004.2 4.2'
    />
  </svg>
);

export const SendIcon = () => (
  <svg class='h-[18px] w-[18px]' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
    <path
      stroke-linecap='round'
      stroke-linejoin='round'
      stroke-width='2'
      d='M6 12L3.27 3.13A59.77 59.77 0 0121.49 12 59.77 59.77 0 013.27 20.88L6 12zm0 0h7.5'
    />
  </svg>
);
