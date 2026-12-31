import { isFocusLost } from '../focusLost.ts';

export const SETTINGS_TITLE_ID = 'settings-title';

/** 押したボタンが消えるか無効になったときに、フォーカスを文書の先頭へ戻さず画面の見出しへ移す */
export const focusTitleIfLost = (): void => {
  setTimeout(() => {
    const active = document.activeElement as HTMLButtonElement | null;
    if (active === null || isFocusLost() || !active.isConnected || active.disabled) {
      document.getElementById(SETTINGS_TITLE_ID)?.focus({ preventScroll: true });
    }
  }, 0);
};

/** 通信中に無効にした操作へ、終わった後でフォーカスを戻す */
export const rememberFocus = (): () => void => {
  const element = globalThis.document?.activeElement as HTMLElement | null | undefined;
  return () => {
    setTimeout(() => {
      if (element?.isConnected && isFocusLost()) element.focus({ preventScroll: true });
    }, 0);
  };
};
