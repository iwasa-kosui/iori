/** 読み込んだ範囲のメッセージ。olderCursor は、これより前のメッセージの続きの位置 */
export type ChatLog<M> = Readonly<{ messages: readonly M[]; olderCursor: string | undefined }>;

type Page<M> = Readonly<{ messages: readonly M[]; cursor: string | null }>;
type IdOf<M> = (message: M) => string | null;

export const ChatLog = {
  of: <M>({ messages, cursor }: Page<M>): ChatLog<M> => ({ messages, olderCursor: cursor ?? undefined }),
  /** 最新のページが前に読み込んだ範囲とつながらなければ、間が抜けないように置き換える */
  refresh: <M>(
    shown: ChatLog<M> | undefined,
    page: Page<M>,
    idOf: IdOf<M>,
    merge: (existing: readonly M[], incoming: readonly M[]) => readonly M[],
  ): ChatLog<M> => {
    const known = new Set<string | null>(shown?.messages.map(idOf).filter((id) => id !== null));
    return shown !== undefined && page.messages.some((message) => known.has(idOf(message)))
      ? { ...shown, messages: merge(shown.messages, page.messages) }
      : ChatLog.of(page);
  },
  withOlder: <M>(
    log: ChatLog<M>,
    page: Page<M>,
    requestedCursor: string,
    prepend: (existing: readonly M[], older: readonly M[]) => readonly M[],
  ): ChatLog<M> =>
    log.olderCursor !== requestedCursor ? log : {
      messages: prepend(log.messages, page.messages),
      olderCursor: page.cursor === null || page.cursor === requestedCursor ? undefined : page.cursor,
    },
} as const;
