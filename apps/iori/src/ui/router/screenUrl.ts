export const pushScreenUrl = (url: string): void => {
  window.history.pushState(window.history.state, '', url);
};

export const replaceScreenUrl = (url: string): void => {
  window.history.replaceState(window.history.state, '', url);
};
