import { HistoryEntry, newEntryKey } from './historyEntry.ts';

export type ScreenUrlWatcher = Readonly<{ beforePush: () => void; afterPush: (entry: HistoryEntry) => void }>;

let watcher: ScreenUrlWatcher | undefined;

export const watchScreenUrl = (next: ScreenUrlWatcher): () => void => {
  watcher = next;
  return () => {
    if (watcher === next) watcher = undefined;
  };
};

export const readHistoryEntry = (): HistoryEntry | undefined => HistoryEntry.parse(window.history.state);

export const writeHistoryEntry = (entry: HistoryEntry): void => {
  window.history.replaceState(entry, '');
};

export const pushHistoryEntry = (current: HistoryEntry, url: string): HistoryEntry => {
  const next = HistoryEntry.next(current, newEntryKey());
  window.history.pushState(next, '', url);
  return next;
};

/** 画面の中のタブなど、同じ画面のままで URL だけを進める */
export const pushScreenUrl = (url: string): void => {
  const entry = readHistoryEntry();
  if (entry === undefined) {
    window.history.pushState(window.history.state, '', url);
    return;
  }
  watcher?.beforePush();
  const next = pushHistoryEntry(entry, url);
  watcher?.afterPush(next);
};

export const replaceScreenUrl = (url: string): void => {
  window.history.replaceState(window.history.state, '', url);
};

/** location.replace('#…') は履歴の state を消すので、代わりに使う */
export const replaceScreenHash = (hash: string): void => {
  const oldURL = window.location.href;
  replaceScreenUrl(`${window.location.pathname}${window.location.search}${hash}`);
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }));
};
