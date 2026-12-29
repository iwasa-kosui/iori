import { segmentListClass, segmentRadioClass } from './styles.ts';

type Option<T extends string> = Readonly<{
  value: T;
  label: string;
  title?: string;
  disabled?: boolean;
}>;

type Props<T extends string> = Readonly<{
  name: string;
  label: string;
  value: T;
  options: ReadonlyArray<Option<T>>;
  onChange: (value: T) => void;
  describedBy?: string;
  disabled?: boolean;
}>;

export const SegmentedRadio = <T extends string>(
  { name, label, value, options, onChange, describedBy, disabled = false }: Props<T>,
) => (
  <div role='radiogroup' aria-label={label} aria-describedby={describedBy} class={segmentListClass}>
    {options.map((option) => {
      const isDisabled = disabled || option.disabled === true;
      return (
        <label
          key={option.value}
          title={option.title}
          class={`flex ${isDisabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
        >
          <input
            type='radio'
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={isDisabled}
            onChange={() => onChange(option.value)}
            class='peer sr-only'
          />
          <span class={segmentRadioClass}>{option.label}</span>
        </label>
      );
    })}
  </div>
);
