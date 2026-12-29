import type { Child } from 'hono/jsx';

import { hintClass } from '../styles.ts';

type Props = Readonly<{
  label: string;
  htmlFor?: string;
  hint?: Child;
  /** 長文の入力欄は、項目名の下に全幅で置く */
  stacked?: boolean;
  /** 1行の入力欄も、項目名の下に置く */
  wide?: boolean;
  /** スイッチの行。行全体を押せるようにする */
  inline?: boolean;
  /** 項目名の右端に出す文字数など */
  aside?: Child;
  status?: Child;
  children?: Child;
}>;

const ROW = 'flex w-full min-h-14 flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-[9px] md:px-5';
const FIELD = 'px-4 py-[9px] md:px-5';

export const SettingRow = (
  { label, htmlFor, hint, stacked = false, wide = false, inline = false, aside, status, children }: Props,
) => {
  const hintText = hint !== undefined && hint !== false && <span class={`block ${hintClass}`}>{hint}</span>;
  if (stacked || wide) {
    return (
      <div class={FIELD}>
        <div class='mb-1.5 flex items-baseline justify-between gap-3 text-[14px]'>
          {htmlFor === undefined
            ? <p class='font-semibold'>{label}</p>
            : <label for={htmlFor} class='font-semibold'>{label}</label>}
          {aside}
        </div>
        {children}
        {hintText}
        {status}
      </div>
    );
  }
  if (inline) {
    return (
      <div>
        <label for={htmlFor} class={`${ROW} cursor-pointer !flex-nowrap hover:bg-field/55`}>
          <span class='min-w-0 flex-1 break-words'>
            {label}
            {hintText}
          </span>
          {children}
        </label>
        {status}
      </div>
    );
  }
  return (
    <div>
      <div class={ROW}>
        <div class='min-w-[10rem] flex-1 break-words'>
          {htmlFor === undefined ? <p>{label}</p> : <label for={htmlFor} class='block'>{label}</label>}
          {hintText}
        </div>
        <div class='flex min-w-0 max-w-full items-center gap-2'>{children}</div>
      </div>
      {status}
    </div>
  );
};

export const rowPaddingClass = 'px-4 md:px-5';

export const sectionActionClass = `flex justify-end gap-2 py-3 ${rowPaddingClass}`;

export const radioRowClass =
  'grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-x-3.5 px-4 py-[11px] hover:bg-field/55 md:px-5';
