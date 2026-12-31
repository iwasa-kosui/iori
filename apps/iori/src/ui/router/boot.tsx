import type { FC } from 'hono/jsx';
import { createRoot } from 'hono/jsx/dom/client';

import type { ScreenProps } from './screen.ts';

export const bootScreen = (Screen: FC<ScreenProps>): void => {
  createRoot(document.getElementById('root')!).render(<Screen pathname={window.location.pathname} />);
};
