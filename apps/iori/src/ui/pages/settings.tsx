import { settingsPageOfPath } from '../components/settings/catalog.ts';
import { SettingsView } from '../components/settings/SettingsView.tsx';
import type { ScreenProps } from '../router/screen.ts';

export const SettingsScreen = ({ pathname }: ScreenProps) => <SettingsView pageId={settingsPageOfPath(pathname)} />;
