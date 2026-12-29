const buttonBase =
  'inline-flex h-10 flex-shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-base font-semibold touch:h-11 disabled:cursor-default disabled:opacity-45';

export const primaryButtonClass = `${buttonBase} bg-accent text-white enabled:hover:bg-accent-hover`;

export const secondaryButtonClass = `${buttonBase} bg-[rgb(var(--soft))] text-ink enabled:hover:bg-line`;

export const dangerButtonClass = `${buttonBase} bg-[rgb(var(--soft))] text-danger enabled:hover:bg-line`;

/** フォームの幅いっぱいに置く、背の高いボタン */
export const wideButtonClass = '!h-[46px] w-full';

export const textButtonClass =
  'inline-flex min-h-10 items-center gap-1 text-sm text-muted touch:min-h-11 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40';

export const dangerTextButtonClass =
  'inline-flex min-h-10 items-center gap-1 text-sm text-danger touch:min-h-11 hover:underline disabled:cursor-not-allowed disabled:opacity-40';

/** 面の上に重ねない。中の入力欄と副ボタンは field の色になる */
export const cardClass = 'rounded-card bg-paper shadow-card [--in:var(--field)] [--soft:var(--field)]';

const fieldBase =
  'rounded-xl border border-transparent bg-[rgb(var(--in))] text-[16px] text-ink focus:border-accent disabled:opacity-50';

export const inputClass =
  `block w-full min-w-0 px-[13px] py-[10px] leading-[1.5] placeholder-muted outline-none focus:bg-paper ${fieldBase}`;

export const selectClass = `h-[42px] max-w-[210px] px-3 ${fieldBase}`;

export const labelClass = 'mb-1.5 block text-[14px] font-semibold text-ink';

export const hintClass = 'text-sm text-muted';

export const linkClass = 'text-accent hover:underline';

export const checkRowClass = 'flex min-h-10 items-center gap-3 text-base text-ink touch:min-h-11';

export const segmentListClass = 'inline-flex max-w-full overflow-x-auto rounded-xl bg-[rgb(var(--soft))] p-0.5';

export const segmentRadioClass =
  'flex min-h-9 flex-shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] px-3 text-sm font-semibold text-muted touch:min-h-10 peer-checked:bg-paper peer-checked:text-ink peer-checked:shadow-card peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[-2px] peer-focus-visible:outline-accent';

export const pageTitleClass = 'mb-4 text-xl font-bold text-ink';

export const dialogOverlayClass = 'fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#2b1d15]/40 p-4';

export const dialogClass =
  'max-h-full w-full max-w-[440px] overflow-y-auto rounded-dialog bg-paper p-5 [--in:var(--field)] [--soft:var(--field)]';

export const postContentClass =
  'break-words text-ink [&_.invisible]:visible [&_a]:text-accent hover:[&_a]:underline [&_blockquote]:mb-3 [&_blockquote]:pl-4 [&_blockquote]:text-muted [&_code]:text-sm [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-3 [&_p:last-child]:mb-0 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:p-4 [&_pre_code]:bg-transparent [&_ul]:list-disc';

export const timelinePostClass = (isSelected: boolean): string =>
  `group/post relative mb-3 grid grid-cols-[44px_minmax(0,1fr)] content-start gap-x-3 ${cardClass} px-3.5 pb-1.5 pt-3.5 md:px-4 md:pb-2 md:pt-4 ${
    isSelected ? 'outline outline-2 outline-accent' : ''
  }`;

export const postContextClass = 'col-start-2 -mt-1 mb-1 flex min-w-0 items-center gap-1.5 text-sm text-muted';

/** 行を並べる1枚の面。行の間は仕切らず、余白で区切る */
export const listCardClass = `${cardClass} space-y-0.5 p-1.5`;

export const listRowClass = 'flex min-w-0 items-start gap-3 rounded-xl px-2.5 py-2.5';

export const listRowHoverClass = 'hover:bg-field touch:hover:bg-transparent';

export const sectionHeadingClass = 'mb-2 px-1 text-sm font-bold text-muted';

export const postAvatarClass =
  'flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-line text-sm font-semibold text-ink';

export const postHeaderClass = 'flex min-w-0 items-baseline gap-x-1.5 leading-[1.4]';

export const postTimeClass = 'ml-auto flex-shrink-0 whitespace-nowrap pl-2 text-sm text-muted';

/** 投稿の中に置く、引用やリンクの枠。面を重ねず線で囲む */
export const quoteBoxClass = 'block overflow-hidden rounded-xl border border-line';

/** 左の操作は件数の有無で位置が動かないように、同じ幅の枠に置く */
export const actionSlotClass = 'flex min-w-0 flex-[0_1_68px]';

export const actionButtonClass = (tone: 'idle' | 'active' | 'pending'): string =>
  `inline-flex h-10 min-w-10 flex-shrink-0 items-center justify-center gap-[5px] rounded-full px-1.5 text-sm touch:h-11 md:px-2.5 ${
    tone === 'active'
      ? 'font-bold text-like hover:bg-field'
      : tone === 'pending'
      ? 'cursor-wait text-muted opacity-50'
      : 'text-muted hover:bg-field hover:text-ink'
  }`;

export const iconButtonClass = (active: boolean): string =>
  `flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl touch:h-11 touch:w-11 disabled:cursor-not-allowed disabled:opacity-50 ${
    active ? 'text-accent hover:bg-field' : 'text-muted hover:bg-field hover:text-ink'
  }`;
