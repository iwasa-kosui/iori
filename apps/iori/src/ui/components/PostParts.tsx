import type { Child } from 'hono/jsx';

import { ACTION_ATTRIBUTE } from '../keyboard/attributes.ts';
import type { CommandId } from '../keyboard/shortcuts.ts';
import { actionButtonClass, actionSlotClass, postAvatarClass, postHeaderClass, postTimeClass } from './styles.ts';

/** 名前のリンクと行き先が同じなので、読み上げと Tab の移動からは外す */
export const PostAvatar = (
  { href, src, initial }: Readonly<{ href: string; src: string | undefined; initial: string }>,
) => (
  <a href={href} class={`${postAvatarClass} self-start`} tabIndex={-1} aria-hidden='true'>
    {src === undefined
      ? initial.toUpperCase()
      : <img src={src} alt='' class='h-11 w-11 object-cover' loading='lazy' />}
  </a>
);

export const PostHeader = (
  { name, handle, profileHref, time, timeTitle, timeHref, children }: Readonly<{
    name: string;
    handle: string;
    profileHref: string;
    time: Child;
    timeTitle: string;
    timeHref: string | undefined;
    children?: Child;
  }>,
) => (
  <div class={postHeaderClass}>
    <a href={profileHref} class='group flex min-w-0 items-baseline gap-x-1.5'>
      <span class='min-w-0 truncate font-bold text-ink group-hover:underline'>{name}</span>
      <span class='min-w-0 flex-[0_100_auto] truncate text-sm text-muted'>@{handle}</span>
    </a>
    {children}
    {timeHref === undefined
      ? <span class={postTimeClass} title={timeTitle}>{time}</span>
      : (
        <a
          href={timeHref}
          class={`${postTimeClass} hover:underline`}
          title={timeTitle}
          {...{ [ACTION_ATTRIBUTE]: 'open' }}
        >
          {time}
        </a>
      )}
  </div>
);

type ActionButtonProps = Readonly<{
  label: string;
  title?: string;
  count?: number;
  tone?: 'idle' | 'active' | 'pending';
  disabled?: boolean;
  shortcut?: CommandId;
  onClick: (event: Event) => void;
  children: Child;
}>;

/** 件数は 0 なら出さない。aria-label で隠れるので、件数も名前に含める */
export const ActionButton = (
  { label, title = label, count = 0, tone = 'idle', disabled, shortcut, onClick, children }: ActionButtonProps,
) => (
  <span class={actionSlotClass}>
    <button
      type='button'
      onClick={onClick}
      class={actionButtonClass(tone)}
      title={title}
      aria-label={count > 0 ? `${label}（${count}件）` : label}
      disabled={disabled}
      {...{ [ACTION_ATTRIBUTE]: shortcut }}
    >
      {children}
      {count > 0 && <span>{count}</span>}
    </button>
  </span>
);

/** 操作できない人に見せる件数 */
export const ActionCount = (
  { label, count, active, children }: Readonly<{ label: string; count: number; active: boolean; children: Child }>,
) => (
  <span class={actionSlotClass}>
    <span class={`${actionButtonClass(active ? 'active' : 'idle')} !bg-transparent`}>
      {children}
      <span class='sr-only'>{label}</span>
      <span>{count}</span>
    </span>
  </span>
);

export const PostActions = ({ children, aside }: Readonly<{ children?: Child; aside?: Child }>) => (
  <div class='-ml-1.5 mt-1 flex items-center md:-ml-2.5'>
    <div class='flex min-w-0 flex-1'>{children}</div>
    <div class='flex flex-shrink-0 items-center'>{aside}</div>
  </div>
);
