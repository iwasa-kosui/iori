const buttonBase =
  'inline-flex min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3.5 text-sm font-medium touch:min-h-11 disabled:cursor-not-allowed disabled:opacity-40';

export const primaryButtonClass = `${buttonBase} bg-ink text-canvas hover:opacity-85`;

export const secondaryButtonClass = `${buttonBase} bg-surface text-ink hover:bg-wash`;

export const dangerButtonClass = `${buttonBase} bg-surface text-danger hover:bg-wash`;

export const textButtonClass =
  'inline-flex min-h-9 items-center gap-1 text-sm text-muted touch:min-h-11 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40';

export const dangerTextButtonClass =
  'inline-flex min-h-9 items-center gap-1 text-sm text-danger touch:min-h-11 hover:underline disabled:cursor-not-allowed disabled:opacity-40';

export const inputClass =
  'block min-h-9 w-full min-w-0 rounded-md border border-line bg-canvas px-3 py-1.5 text-[14px] text-ink placeholder-faint touch:min-h-11 focus:border-ink disabled:opacity-50';

export const labelClass = 'mb-1.5 block text-sm font-medium text-ink';

export const hintClass = 'text-xs text-faint';

export const linkClass = 'text-accent hover:underline';

export const checkRowClass = 'flex min-h-9 items-center gap-3 text-sm text-ink touch:min-h-11';

export const tabListClass = 'flex overflow-x-auto border-b border-line';

export const tabClass = (selected: boolean): string =>
  `min-h-10 whitespace-nowrap border-b-2 px-3 text-sm font-medium touch:min-h-11 ${
    selected ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink'
  }`;

export const segmentListClass = 'inline-flex max-w-full overflow-x-auto rounded-md bg-surface p-0.5';

const segmentBase =
  'flex min-h-8 items-center justify-center whitespace-nowrap rounded-[7px] px-3 text-sm font-medium touch:min-h-10';

export const segmentTabClass = (selected: boolean): string =>
  `${segmentBase} ${selected ? 'bg-thumb text-ink shadow-thumb' : 'text-muted hover:text-ink'}`;

export const segmentRadioClass =
  `${segmentBase} text-muted peer-checked:bg-thumb peer-checked:text-ink peer-checked:shadow-thumb peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-ink`;

export const pageTitleClass = 'mb-4 text-xl font-bold tracking-[-0.01em] text-ink';

export const dialogOverlayClass = 'fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4';

export const dialogClass =
  'max-h-full w-full max-w-lg overflow-y-auto rounded-panel border border-line bg-canvas p-5 shadow-overlay';

export const postContentClass =
  'break-words text-ink [&_.invisible]:visible [&_a]:text-accent hover:[&_a]:underline [&_blockquote]:mb-3 [&_blockquote]:pl-4 [&_blockquote]:text-muted [&_code]:text-sm [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-3 [&_p:last-child]:mb-0 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:p-4 [&_pre_code]:bg-transparent [&_ul]:list-disc';

export const timelinePostClass = (isSelected: boolean): string =>
  `group/post relative border-b border-line py-4 ${isSelected ? 'bg-surface' : ''}`;

export const postContextClass = 'mb-1 truncate pl-[3.25rem] text-xs text-faint';

export const postAvatarClass =
  'flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface text-sm font-semibold text-ink';

export const postHeaderClass = 'flex min-w-0 items-baseline gap-x-2';

export const postTimeClass = 'ml-auto flex-shrink-0 whitespace-nowrap text-sm text-faint';

// 390px 幅でも8個の操作が1行に収まるよう、幅だけ縮むことを許す
export const actionRowClass = 'relative -mx-3 mt-1 flex items-center';

export const actionSlotClass = 'flex h-9 min-w-0 flex-[0_1_2.75rem] items-center justify-center gap-1 touch:h-11';

export const actionButtonClass = (tone: 'idle' | 'active' | 'pending'): string =>
  `${actionSlotClass} rounded-md text-sm transition-colors ${
    tone === 'active'
      ? 'text-accent'
      : tone === 'pending'
      ? 'cursor-wait text-muted opacity-50'
      : 'text-muted hover:text-ink'
  }`;

export const iconButtonClass = (active: boolean): string =>
  `flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md touch:h-11 touch:w-11 disabled:cursor-not-allowed disabled:opacity-50 ${
    active ? 'text-accent hover:bg-surface' : 'text-muted hover:bg-surface hover:text-ink'
  }`;
