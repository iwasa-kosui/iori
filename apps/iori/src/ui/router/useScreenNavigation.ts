import { useLayoutEffect, useRef, useState } from 'hono/jsx';

import { navigateTo, replaceWith } from './navigate.ts';

export type ScreenNavigation = Readonly<{
  isShown: () => boolean;
  assign: (url: string) => void;
  replace: (url: string) => void;
}>;

/** 応答を待った後の移動に使う。待つ間に画面が外れていれば何もしない */
export const useScreenNavigation = (): ScreenNavigation => {
  const isShownRef = useRef(false);

  // useEffect は次のフレームまで動かず、その前に外れると後片付けも動かない
  useLayoutEffect(() => {
    isShownRef.current = true;
    return () => {
      isShownRef.current = false;
    };
  }, []);

  const [navigation] = useState<ScreenNavigation>(() => {
    const isShown = () => isShownRef.current === true;
    return {
      isShown,
      assign: (url) => {
        if (isShown()) navigateTo(url);
      },
      replace: (url) => {
        if (isShown()) replaceWith(url);
      },
    };
  });
  return navigation;
};
