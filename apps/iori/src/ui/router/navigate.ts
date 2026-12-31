/** 画面を移った後に window へ送る */
export const NAVIGATED_EVENT = 'iori:navigated';

export type InPageNavigator = Readonly<{
  /** 画面内で移れないときは false を返す */
  move: (url: string, history: 'push' | 'replace') => boolean;
}>;

let navigator: InPageNavigator | undefined;

export const setInPageNavigator = (next: InPageNavigator): () => void => {
  navigator = next;
  return () => {
    if (navigator === next) navigator = undefined;
  };
};

export const navigateTo = (url: string): void => {
  if (navigator?.move(url, 'push') !== true) window.location.assign(url);
};

export const replaceWith = (url: string): void => {
  if (navigator?.move(url, 'replace') !== true) window.location.replace(url);
};

type Press = () => void;
let onSameScreenPress: Press | undefined;

/** 表示中の画面のリンクを押したときの動きを、画面が決める。決めなければ、先頭から開き直す */
export const handleSameScreenPress = (press: Press): () => void => {
  onSameScreenPress = press;
  return () => {
    if (onSameScreenPress === press) onSameScreenPress = undefined;
  };
};

export const sameScreenPress = (): Press | undefined => onSameScreenPress;

let isFullLoadNeeded = false;

/** 新しい版の配備やサイト名の変更の後は、次の移動で HTML から読み直す */
export const requireFullLoad = (): void => {
  isFullLoadNeeded = true;
};

export const needsFullLoad = (): boolean => isFullLoadNeeded;
