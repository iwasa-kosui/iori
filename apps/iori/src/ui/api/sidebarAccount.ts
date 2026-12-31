import type { CredentialAccount } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';

export const applySidebarAccount = (root: ParentNode, me: CredentialAccount): void => {
  const link = root.querySelector<HTMLAnchorElement>('[data-sidebar-account]');
  if (link === null) return;
  link.href = `/users/${me.username}`;
  const avatar = link.querySelector<HTMLImageElement>('[data-sidebar-avatar]');
  const avatarUrl = safeUrl(me.avatar);
  if (avatar !== null && avatarUrl !== undefined) avatar.src = avatarUrl;
  const name = link.querySelector<HTMLElement>('[data-sidebar-name]');
  if (name !== null) name.textContent = me.display_name.trim() === '' ? me.username : me.display_name;
  const handle = link.querySelector<HTMLElement>('[data-sidebar-handle]');
  const host = globalThis.location?.host;
  if (handle !== null && host !== undefined) handle.textContent = `@${me.username}@${host}`;
  if (link.pathname === globalThis.location?.pathname) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
  link.hidden = false;
};
