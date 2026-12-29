import type { Child } from 'hono/jsx';

import { hintClass } from '../styles.ts';

type Props = Readonly<{
  label: string;
  htmlFor?: string;
  hint?: Child;
  /** 長文の入力欄は、項目名の下に全幅で置く */
  stacked?: boolean;
  /** 入力欄や選択欄は、行の右側で幅をそろえる */
  wide?: boolean;
  children?: Child;
}>;

export const SettingRow = ({ label, htmlFor, hint, stacked = false, wide = false, children }: Props) => {
  const name = htmlFor === undefined
    ? <p class='text-sm font-medium text-ink'>{label}</p>
    : <label for={htmlFor} class='block text-sm font-medium text-ink'>{label}</label>;
  return (
    <div
      class={stacked
        ? 'space-y-2 py-3'
        : 'flex min-h-[60px] flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3'}
    >
      <div class='min-w-0'>
        {name}
        {hint !== undefined && hint !== false && <p class={hintClass}>{hint}</p>}
      </div>
      {stacked
        ? <div>{children}</div>
        : <div class={`flex max-w-full items-center justify-end gap-2 ${wide ? 'w-full sm:w-80' : ''}`}>{children}
        </div>}
    </div>
  );
};

export const rowListClass = 'divide-y divide-line';

export const sectionActionClass = 'flex justify-end gap-3 pt-3';
