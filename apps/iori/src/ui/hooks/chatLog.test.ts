import { describe, expect, it } from 'vitest';

import { ChatLog } from './chatLog.ts';

type Message = Readonly<{ id: string | null }>;

const log = (olderCursor: string | undefined, ...ids: readonly (string | null)[]): ChatLog<Message> => ({
  messages: ids.map((id) => ({ id })),
  olderCursor,
});
const page = (cursor: string | null, ...ids: readonly (string | null)[]) => ({
  messages: log(undefined, ...ids).messages,
  cursor,
});
const idOf = ({ id }: Message) => id;
const merge = (existing: readonly Message[], incoming: readonly Message[]) => [
  ...existing,
  ...incoming.filter(({ id }) => !existing.some((message) => message.id === id)),
];

describe('ChatLog', () => {
  it('最新のページが前の範囲とつながれば、前のメッセージと続きの位置を残して足す', () => {
    expect(ChatLog.refresh(log('c0', '1', '2', '3'), page('c2', '3', '4'), idOf, merge))
      .toEqual(log('c0', '1', '2', '3', '4'));
  });

  it('つながらなければ、間が抜けないように最新のページに置き換える', () => {
    expect(ChatLog.refresh(log('c0', '1', '2'), page('c8', '8', '9'), idOf, merge)).toEqual(log('c8', '8', '9'));
  });

  it('ID の無いメッセージだけでは、つながったとみなさない', () => {
    expect(ChatLog.refresh(log(undefined, null), page('c8', null, '9'), idOf, merge)).toEqual(log('c8', null, '9'));
  });

  it('以前のメッセージは、頼んだ位置が今の続きと同じときだけ足す', () => {
    const prepend = (existing: readonly Message[], older: readonly Message[]) => [...older, ...existing];
    const shown = log('c1', '5');

    expect(ChatLog.withOlder(shown, page('c0', '3', '4'), 'c1', prepend)).toEqual(log('c0', '3', '4', '5'));
    expect(ChatLog.withOlder(shown, page('c0', '3', '4'), 'other', prepend)).toBe(shown);
    expect(ChatLog.withOlder(shown, page('c1', '4'), 'c1', prepend).olderCursor).toBeUndefined();
  });
});
