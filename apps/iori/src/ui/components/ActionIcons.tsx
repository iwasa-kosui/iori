import { NavIcon } from './NavIcon.tsx';

const iconClass = 'h-[19px] w-[19px]';

export const ReplyIcon = ({ class: className = iconClass }: Readonly<{ class?: string }>) => (
  <NavIcon paths={['M20 12a8 7 0 0 1-11.5 6.2L4 20l1.3-4A7 7 0 0 1 4 12a8 7 0 0 1 16 0z']} class={className} />
);

export const RepostIcon = (
  { filled, class: className = iconClass }: Readonly<{ filled: boolean; class?: string }>,
) => (
  <NavIcon
    paths={['M5 13V8h12l-3-3M19 11v5H7l3 3']}
    class={`${className} ${filled ? '[stroke-width:2.3]' : ''}`}
  />
);

export const HeartIcon = ({ filled, class: className = iconClass }: Readonly<{ filled: boolean; class?: string }>) => (
  <NavIcon
    paths={[
      'M12 20.5s-8.5-5.3-8.5-11A4.7 4.7 0 0 1 12 6.8a4.7 4.7 0 0 1 8.5 2.7c0 5.7-8.5 11-8.5 11z',
    ]}
    class={`${className} ${filled ? 'fill-current' : ''}`}
  />
);

export const SmileIcon = ({ class: className = iconClass }: Readonly<{ class?: string }>) => (
  <NavIcon
    paths={['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8.5 14c1.5 3 5.5 3 7 0M9 9.5h.01M15 9.5h.01']}
    class={className}
  />
);

export const BookmarkIcon = ({ filled }: Readonly<{ filled: boolean }>) => (
  <NavIcon paths={['M6 4h12v17l-6-5-6 5z']} class={`${iconClass} ${filled ? 'fill-current' : ''}`} />
);

export const MoreIcon = () => (
  <NavIcon paths={['M5 12h.01M12 12h.01M19 12h.01']} class={`${iconClass} [stroke-width:3]`} />
);
