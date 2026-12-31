/** 画面を替えずに URL だけを変え、履歴に1件足す */
export const pushScreenUrl = (url: string): void => {
  window.history.pushState(window.history.state, '', url);
};

/** 画面を替えずに、今の履歴の URL だけを書き換える */
export const replaceScreenUrl = (url: string): void => {
  window.history.replaceState(window.history.state, '', url);
};
