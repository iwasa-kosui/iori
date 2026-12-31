let isAllowed = false;

/** メッセージを開ける利用者か。未読の件数の応答で分かる。分からない間は、サーバーに判断を任せる */
export const messagesAccess = {
  isAllowed: (): boolean => isAllowed,
  set: (next: boolean): void => {
    isAllowed = next;
  },
} as const;
