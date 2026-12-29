import type { RegistrationMode } from '../../api/mastodonClient.ts';
import type { PostVisibility } from '../postVisibility.ts';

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

export const SETTINGS_GROUP_TITLES: Readonly<Record<SettingsGroup, string>> = { self: '自分', server: 'サーバー' };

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

export const settingsPath = (id: SettingsPageId): string => `/settings/${id}`;

export const settingsPageOfPath = (pathname: string): SettingsPageId | undefined => {
  const id = /^\/settings\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id !== undefined && isSettingsPageId(id) ? id : undefined;
};

export type BlueskyFact =
  | Readonly<{ kind: 'linked'; handle: string }>
  | Readonly<{ kind: 'unlinked' }>
  | Readonly<{ kind: 'unavailable' }>;

/** 一覧と画面の出し分けに使う状態。取得できていないものは持たない */
export type SettingsFacts = Readonly<{
  displayName?: string;
  bluesky?: BlueskyFact;
  visibility?: PostVisibility;
  actorPluginCount?: number;
  aiAvailable?: boolean;
  siteName?: string;
  registrationMode?: RegistrationMode;
  relayCount?: number;
  blockedDomainCount?: number;
  installedPluginCount?: number;
}>;

export type SettingsEntry = Readonly<{ id: SettingsPageId; title: string; state: string | undefined }>;

export const VISIBILITY_LABELS: Readonly<Record<PostVisibility, string>> = {
  public: '公開',
  unlisted: '未収載',
  private: 'フォロワー限定',
};

const REGISTRATION_MODE_LABELS: Readonly<Record<RegistrationMode, string>> = {
  invite: '招待制',
  admin_created: '管理者が作成',
  open: '誰でも',
};

const blueskyState = (fact: BlueskyFact | undefined): string | undefined =>
  fact?.kind === 'linked' ? `@${fact.handle}` : fact?.kind === 'unlinked' ? 'Bluesky 未連携' : undefined;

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
    case 'account':
      return blueskyState(facts.bluesky);
    case 'posting':
      return facts.visibility === undefined ? undefined : VISIBILITY_LABELS[facts.visibility];
    case 'site':
      return facts.siteName;
    case 'users':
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

export type SettingsAccess = 'allowed' | 'checking' | 'adminOnly';

/** サーバーの画面は管理者にだけ中身を描く。権限の検査そのものは API が行う */
export const settingsAccess = (
  id: SettingsPageId,
  admin: Readonly<{ isAdmin: boolean; isResolved: boolean }>,
): SettingsAccess =>
  SETTINGS_PAGES[id].group === 'self' || admin.isAdmin ? 'allowed' : admin.isResolved ? 'adminOnly' : 'checking';

/** ダイジェストは AI が使えるサーバーだけに出す */
export const showsDigest = (aiAvailable: boolean | undefined): boolean => aiAvailable === true;

/** 連携できないサーバーで、未連携の利用者には連携の欄を出さない */
export const showsBlueskyConnection = (fact: BlueskyFact | undefined): boolean => fact?.kind !== 'unavailable';

/** Bluesky に送らない利用者には、送信の制限を伝えない */
export const showsBlueskyVisibilityNote = (fact: BlueskyFact | undefined): boolean => fact?.kind === 'linked';

export const profileTabIds = ['iori', 'bluesky'] as const;
export const federationTabIds = ['relays', 'blocked'] as const;

export type RegistrationTabId = 'mode' | 'invites' | 'accounts';

export const registrationTabIds = (mode: RegistrationMode | undefined): readonly [
  RegistrationTabId,
  ...RegistrationTabId[],
] => mode === 'invite' ? ['mode', 'invites', 'accounts'] : ['mode', 'accounts'];

/** 登録を誰にでも開く変更は、選び間違いの影響が大きいので確認する */
export const needsRegistrationConfirmation = (next: RegistrationMode): boolean => next === 'open';
