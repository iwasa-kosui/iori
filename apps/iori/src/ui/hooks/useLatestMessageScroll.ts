import { useCallback, useLayoutEffect, useRef } from 'hono/jsx';

import { releasePosition } from '../router/screenPosition.ts';

const NEAR_BOTTOM_PX = 200;

export const isNearLatestMessage = (): boolean =>
  document.documentElement.scrollHeight - window.scrollY - window.innerHeight < NEAR_BOTTOM_PX;

/** messages が次に変わったときに、最新のメッセージまで移す関数を返す */
export const useLatestMessageScroll = (messages: readonly unknown[] | undefined): () => void => {
  // 残した会話を開いたときも最新から見せる。戻る操作では、この後にルーターが前の位置へ合わせる
  const isRequested = useRef(messages !== undefined);

  useLayoutEffect(() => {
    if (!isRequested.current) return;
    isRequested.current = false;
    releasePosition();
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
  }, [messages]);

  return useCallback(() => {
    isRequested.current = true;
  }, []);
};
