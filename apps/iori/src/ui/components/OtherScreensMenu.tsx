import { useRef, useState } from 'hono/jsx';

import { readTranslator } from '../api/instanceSettings.ts';
import { Menu, menuItemClass } from './Menu.tsx';

/** 下部メニューに入らない画面への導線。860px 以下で出す */
export const OtherScreensMenu = (
  { username, avatarUrl }: Readonly<{ username: string; avatarUrl: string | undefined }>,
) => {
  const t = readTranslator(document);
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const links = [
    { href: `/users/${username}`, label: t('nav.profile') },
    { href: '/likes', label: t('nav.likes') },
    { href: '/bookmarks', label: t('nav.bookmarks') },
    { href: '/feeds', label: t('nav.feeds') },
    { href: '/articles', label: t('nav.articles') },
    { href: '/federated', label: t('pageTitle.federatedTimeline') },
  ];
  return (
    <>
      <button
        ref={button}
        type='button'
        aria-label={t('nav.more')}
        aria-haspopup='menu'
        aria-expanded={isOpen ? 'true' : 'false'}
        onClick={() => setIsOpen((open) => !open)}
        class='flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full'
      >
        {avatarUrl === undefined
          ? (
            <span class='flex h-9 w-9 items-center justify-center rounded-full bg-line font-semibold'>
              {username.charAt(0).toUpperCase()}
            </span>
          )
          : <img src={avatarUrl} alt='' class='h-9 w-9 rounded-full object-cover' />}
      </button>
      {isOpen && (
        <Menu label={t('nav.more')} anchor={button} onClose={() => setIsOpen(false)}>
          {links.map((link) => (
            <a key={link.href} href={link.href} role='menuitem' class={menuItemClass}>{link.label}</a>
          ))}
        </Menu>
      )}
    </>
  );
};
