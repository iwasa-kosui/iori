import { bootScreen } from './boot.tsx';
import type { InPageScreen } from './inPageRoutes.ts';
import { startRouter } from './router.tsx';
import { createScreenModules, type Screen, screenLoaders } from './screenModules.ts';

export const bootInPageScreen = (screen: InPageScreen, Screen: Screen): void => {
  const isEnabled = document.getElementById('root')?.dataset.clientNav === 'enabled';
  if (isEnabled && startRouter(createScreenModules(screenLoaders, { screen, Screen })) !== undefined) return;
  bootScreen(Screen);
};
