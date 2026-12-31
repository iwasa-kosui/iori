type SendingDrafts = ReadonlySet<string>;

const SendingDrafts = {
  none: new Set() as SendingDrafts,
  /** すでに送信中なら undefined を返す */
  start: (drafts: SendingDrafts, name: string): SendingDrafts | undefined =>
    drafts.has(name) ? undefined : new Set([...drafts, name]),
  finish: (drafts: SendingDrafts, name: string): SendingDrafts =>
    new Set([...drafts].filter((draft) => draft !== name)),
} as const;

export type SentDraft<T> = Readonly<{ value: T }>;

type Watcher = Readonly<{
  name: string;
  onChange: (isSending: boolean) => void;
  onSent: (sent: SentDraft<unknown>) => void;
}>;

let sending = SendingDrafts.none;
const watchers = new Set<Watcher>();
const left = new Set<Watcher>();

const watchersOf = (name: string): readonly Watcher[] => [...watchers].filter((watcher) => watcher.name === name);

/** 画面を移っても続く、下書きの送信 */
export const draftSending = {
  isSending: (name: string): boolean => sending.has(name),
  start: (name: string): boolean => {
    const next = SendingDrafts.start(sending, name);
    if (next === undefined) return false;
    sending = next;
    for (const watcher of watchersOf(name)) watcher.onChange(true);
    return true;
  },
  /** 失敗したら sent に undefined を渡す */
  finish: (name: string, sent: SentDraft<unknown> | undefined): void => {
    sending = SendingDrafts.finish(sending, name);
    for (const watcher of watchersOf(name)) {
      if (sent !== undefined) watcher.onSent(sent);
      watcher.onChange(false);
      if (left.delete(watcher)) watchers.delete(watcher);
    }
  },
  watch: (watcher: Watcher): () => void => {
    watchers.add(watcher);
    return () => {
      // 残した下書きは、書いた画面だけが消せる
      if (sending.has(watcher.name)) left.add(watcher);
      else watchers.delete(watcher);
    };
  },
} as const;
