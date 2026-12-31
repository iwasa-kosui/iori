import type { FC } from 'hono/jsx';
import { createRoot } from 'hono/jsx/dom/client';

import type { ScreenProps } from './screen.ts';
import { ScreenPath } from './useScreenState.ts';

export const bootScreen = (Screen: FC<ScreenProps>): void => {
  const { pathname } = window.location;
  createRoot(document.getElementById('root')!).render(
    <ScreenPath.Provider value={pathname}>
      <Screen pathname={pathname} />
    </ScreenPath.Provider>,
  );
};
