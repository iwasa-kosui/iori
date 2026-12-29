import type { SettingsPageId } from './catalog.ts';

const PEOPLE =
  'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM2 19c.5-3.5 3-5 6.5-5s6 1.5 6.5 5M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .5 3.5 2 4 4.5';
const PLUGIN = 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4';

export const SETTINGS_ICONS: Readonly<Record<SettingsPageId, readonly string[]>> = {
  profile: ['M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 20c1-4 4-6 8-6s7 2 8 6'],
  posting: ['M4 20l1-5L16 4l4 4L9 19z'],
  account: ['M14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM13 12l7 7M17 16l-2 2'],
  'my-plugins': [PLUGIN],
  site: ['M4 5h16v14H4zM4 9h16M7 7h.01'],
  users: [PEOPLE],
  federation: [
    'M12 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM7 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM20 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM9 7l-3 9M12 6l5 8M7 18l9-2',
  ],
  plugins: [PLUGIN],
};
