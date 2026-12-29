import { render } from 'hono/jsx/dom';

import { settingsPageOfPath } from '../components/settings/catalog.ts';
import { SettingsView } from '../components/settings/SettingsView.tsx';

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<SettingsView pageId={settingsPageOfPath(window.location.pathname)} />, root);
}
