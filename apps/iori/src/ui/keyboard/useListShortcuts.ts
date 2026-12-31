import { useEffect } from 'hono/jsx';

import { type CommandHandlers, listNavigator, registerShortcuts } from './keyboard.ts';

export type ListKind = 'posts' | 'notifications';

const listHandlers = (kind: ListKind): CommandHandlers => {
  const navigator = listNavigator();
  const movement: CommandHandlers = {
    next: () => navigator.move('next'),
    previous: () => navigator.move('previous'),
    open: () => navigator.act('open'),
    escape: () => navigator.clear(),
  };
  if (kind === 'notifications') return movement;
  return {
    ...movement,
    top: () => navigator.jump('top'),
    bottom: () => navigator.jump('bottom'),
    reply: () => navigator.act('reply'),
    like: () => navigator.act('like'),
    repost: () => navigator.act('repost'),
    quote: () => navigator.act('quote'),
    bookmark: () => navigator.act('bookmark'),
    react: () => navigator.act('react'),
  };
};

export const useListShortcuts = (kind: ListKind): void => {
  useEffect(() => registerShortcuts(listHandlers(kind)), [kind]);
};
