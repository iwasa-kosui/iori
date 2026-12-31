import { createRoot } from 'hono/jsx/dom/client';

import { fetchVerifyCredentials } from '../api/mastodonClient.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { readMeCache } from '../api/pageCache.ts';
import { hasActionOnScreen, ShortcutHelp, shownShortcuts } from '../components/ShortcutHelp.tsx';
import { showToast } from '../components/toast.ts';
import { HELP_ATTRIBUTE } from '../keyboard/attributes.ts';
import { availableCommands, type CommandHandlers, registerShortcuts } from '../keyboard/keyboard.ts';
import { NAVIGATED_EVENT, navigateTo } from '../router/navigate.ts';

const navigate = (path: string): boolean => {
  navigateTo(path);
  return true;
};

const openProfile = (): boolean => {
  const me = readMeCache();
  if (me !== undefined) return navigate(`/users/${me.username}`);
  fetchVerifyCredentials().then(
    (account) => navigate(`/users/${account.username}`),
    (error) => {
      console.error('Failed to open the profile:', error);
      showToast('プロフィールを開けませんでした', 'error');
    },
  );
  return true;
};

const compose = (): boolean => {
  if (document.getElementById('post-modal') === null) return navigate('/#post-modal');
  const focused = document.activeElement as HTMLElement | null;
  window.location.hash = '#post-modal';
  // '#…' への移動はフォーカスを外すので、戻してから開き、閉じたときの戻り先にする
  focused?.focus({ preventScroll: true });
  return true;
};

const createHelp = () => {
  let root: ReturnType<typeof createRoot> | undefined;
  return (): boolean => {
    if (root === undefined) {
      const host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
    }
    const current = root;
    window.addEventListener(NAVIGATED_EVENT, () => current.render(null), { once: true });
    current.render(
      <ShortcutHelp
        shortcuts={shownShortcuts(availableCommands(), hasActionOnScreen)}
        onClose={() => current.render(null)}
      />,
    );
    return true;
  };
};

const globalHandlers = (isLoggedIn: boolean, openHelp: () => boolean): CommandHandlers => ({
  help: openHelp,
  goHome: () => navigate('/'),
  ...(isLoggedIn
    ? {
      compose,
      search: () => navigate('/search#focus'),
      goNotifications: () => navigate('/notifications'),
      goMessages: () => navigate('/messages'),
      goBookmarks: () => navigate('/bookmarks'),
      goLikes: () => navigate('/likes'),
      goSettings: () => navigate('/settings'),
      goProfile: openProfile,
    }
    : {}),
});

if (globalThis.window) {
  const openHelp = createHelp();
  registerShortcuts(globalHandlers(readIsLoggedIn(document), openHelp), 'global');
  document.addEventListener('click', (event) => {
    if ((event.target as Element).closest(`[${HELP_ATTRIBUTE}]`) !== null) openHelp();
  });
}
