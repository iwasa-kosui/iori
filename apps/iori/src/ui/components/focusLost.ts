/** 画面を移ると本文の枠にフォーカスが移る。何も選んでいないのと同じに扱う */
export const isFocusLost = (): boolean => {
  const active = document.activeElement;
  return active === null || active === document.body || active.tagName === 'MAIN';
};
