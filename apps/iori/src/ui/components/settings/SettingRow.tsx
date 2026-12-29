import type { Child } from 'hono/jsx';

import { hintClass, labelClass } from '../styles.ts';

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
  status?: Child;
  children?: Child;
}>;

const ROW = 'flex w-full min-h-14 flex-wrap items-center gap-x-4 gap-y-1.5 py-[9px]';

export const SettingRow = (
  { label, htmlFor, hint, stacked = false, wide = false, inline = false, status, children }: Props,
) => {
  const hintText = hint !== undefined && hint !== false && <span class={`block ${hintClass}`}>{hint}</span>;
  if (stacked || wide) {
    return (
      <div class='py-[9px]'>
        {htmlFor === undefined
          ? <p class={labelClass}>{label}</p>
          : <label for={htmlFor} class={labelClass}>{label}</label>}
        {children}
        {hintText}
        {status}
      </div>
    );
  }
  if (inline) {
    return (
      <div>
        <label for={htmlFor} class={`${ROW} cursor-pointer !flex-nowrap`}>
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
    <div class={ROW}>
      <div class='min-w-[10rem] flex-1 break-words'>
        {htmlFor === undefined ? <p>{label}</p> : <label for={htmlFor} class='block'>{label}</label>}
        {hintText}
      </div>
      <div class='min-w-0 max-w-full'>
        <div class='flex items-center gap-2'>{children}</div>
        {status}
      </div>
    </div>
  );
};

export const sectionActionClass = 'flex justify-end gap-2 py-3';
