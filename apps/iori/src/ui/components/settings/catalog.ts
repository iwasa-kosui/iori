import type { RegistrationMode } from '../../api/mastodonClient.ts';
import type { PostVisibility } from '../postVisibility.ts';

export type SettingsPageId =
  | 'profile'
  | 'bluesky'
  | 'posting'
  | 'login'
  | 'my-plugins'
  | 'site'
  | 'registration'
  | 'federation'
  | 'plugins';

export type SettingsGroup = 'self' | 'server';

export const SETTINGS_PAGES: Readonly<Record<SettingsPageId, Readonly<{ group: SettingsGroup; title: string }>>> = {
  profile: { group: 'self', title: 'プロフィール' },
  bluesky: { group: 'self', title: 'Bluesky' },
  posting: { group: 'self', title: '投稿と通知' },
  login: { group: 'self', title: 'ログイン' },
  'my-plugins': { group: 'self', title: 'プラグイン' },
  site: { group: 'server', title: 'サイト' },
  registration: { group: 'server', title: 'ユーザー登録' },
  federation: { group: 'server', title: '連合' },
  plugins: { group: 'server', title: 'プラグイン' },
};

const isSettingsPageId = (value: string): value is SettingsPageId => Object.hasOwn(SETTINGS_PAGES, value);

export const settingsPath = (id: SettingsPageId): string => `/settings/${id}`;

export const settingsPageOfPath = (pathname: string): SettingsPageId | undefined => {
  const id = /^\/settings\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id !== undefined && isSettingsPageId(id) ? id : undefined;
};

export type BlueskyFact =
  | Readonly<{ kind: 'linked'; handle: string }>
  | Readonly<{ kind: 'unlinked' }>
  | Readonly<{ kind: 'unavailable' }>;

/** 一覧に出す状態。取得できていないものは持たない */
export type SettingsFacts = Readonly<{
  displayName?: string;
  bluesky?: BlueskyFact;
  visibility?: PostVisibility;
  passkeyCount?: number;
  actorPluginCount?: number;
  siteName?: string;
  registrationMode?: RegistrationMode;
  relayCount?: number;
  blockedDomainCount?: number;
  installedPluginCount?: number;
}>;

export type SettingsEntry = Readonly<{ id: SettingsPageId; title: string; state: string | undefined }>;

const VISIBILITY_LABELS: Readonly<Record<PostVisibility, string>> = {
  public: '公開',
  unlisted: '未収載',
  private: 'フォロワー限定',
};

export const REGISTRATION_MODE_LABELS: Readonly<Record<RegistrationMode, string>> = {
  invite: '招待制',
  admin_created: '管理者が作成',
  open: '誰でも',
};

const blueskyState = (fact: BlueskyFact | undefined): string | undefined =>
  fact?.kind === 'linked' ? `@${fact.handle}` : fact?.kind === 'unlinked' ? '未連携' : undefined;

const passkeyState = (count: number | undefined): string | undefined =>
  count === undefined ? undefined : count === 0 ? 'パスワードのみ' : `パスキー ${count}件`;

const federationState = (relays: number | undefined, blocked: number | undefined): string | undefined => {
  const parts = [
    ...(relays !== undefined && relays > 0 ? [`リレー ${relays}件`] : []),
    ...(blocked !== undefined && blocked > 0 ? [`拒否 ${blocked}件`] : []),
  ];
  return parts.length === 0 ? undefined : parts.join('、');
};

const stateOf = (id: SettingsPageId, facts: SettingsFacts): string | undefined => {
  switch (id) {
    case 'profile':
      return facts.displayName;
    case 'bluesky':
      return blueskyState(facts.bluesky);
    case 'posting':
      return facts.visibility === undefined ? undefined : VISIBILITY_LABELS[facts.visibility];
    case 'login':
      return passkeyState(facts.passkeyCount);
    case 'site':
      return facts.siteName;
    case 'registration':
      return facts.registrationMode === undefined ? undefined : REGISTRATION_MODE_LABELS[facts.registrationMode];
    case 'federation':
      return federationState(facts.relayCount, facts.blockedDomainCount);
    case 'my-plugins':
    case 'plugins':
      return undefined;
  }
};

/** 使えない機能と、中身の無いプラグインの項目は出さない */
const isShown = (id: SettingsPageId, facts: SettingsFacts): boolean => {
  switch (id) {
    case 'bluesky':
      return facts.bluesky?.kind !== 'unavailable';
    case 'my-plugins':
      return (facts.actorPluginCount ?? 0) > 0;
    case 'plugins':
      return (facts.installedPluginCount ?? 0) > 0;
    default:
      return true;
  }
};

export const settingsEntries = (group: SettingsGroup, facts: SettingsFacts): readonly SettingsEntry[] =>
  (Object.keys(SETTINGS_PAGES) as SettingsPageId[])
    .filter((id) => SETTINGS_PAGES[id].group === group && isShown(id, facts))
    .map((id) => ({ id, title: SETTINGS_PAGES[id].title, state: stateOf(id, facts) }));

export const postingTabIds = ['posting', 'notifications', 'digest'] as const;
export const blueskyTabIds = ['connection', 'profile'] as const;
export const federationTabIds = ['relays', 'blocked'] as const;

export type RegistrationTabId = 'mode' | 'invites' | 'accounts';

export const registrationTabIds = (mode: RegistrationMode | undefined): readonly [
  RegistrationTabId,
  ...RegistrationTabId[],
] => mode === 'invite' ? ['mode', 'invites', 'accounts'] : ['mode', 'accounts'];
