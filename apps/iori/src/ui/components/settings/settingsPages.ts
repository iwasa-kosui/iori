export type SettingsPageId =
  | 'profile'
  | 'account'
  | 'posting'
  | 'my-plugins'
  | 'site'
  | 'users'
  | 'federation'
  | 'plugins';

export type SettingsGroup = 'self' | 'server';

export const SETTINGS_PAGES: Readonly<Record<SettingsPageId, Readonly<{ group: SettingsGroup; title: string }>>> = {
  profile: { group: 'self', title: 'プロフィール' },
  account: { group: 'self', title: 'アカウント' },
  posting: { group: 'self', title: '投稿と通知' },
  'my-plugins': { group: 'self', title: 'プラグイン' },
  site: { group: 'server', title: 'サイト' },
  users: { group: 'server', title: 'ユーザー' },
  federation: { group: 'server', title: '連合' },
  plugins: { group: 'server', title: 'プラグイン' },
};

const isSettingsPageId = (value: string): value is SettingsPageId => Object.hasOwn(SETTINGS_PAGES, value);

/** /settings で、メニューの横に出すページ */
export const DEFAULT_SETTINGS_PAGE: SettingsPageId = 'profile';

export const settingsPath = (id: SettingsPageId): string => `/settings/${id}`;

export const settingsPageOfPath = (pathname: string): SettingsPageId | undefined => {
  const id = /^\/settings\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id !== undefined && isSettingsPageId(id) ? id : undefined;
};
