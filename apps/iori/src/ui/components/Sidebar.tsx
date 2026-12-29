import type { FC } from 'hono/jsx';

import type { InstanceLocale } from '../../domain/instanceSettings/instanceSettings.ts';
import { createTranslator } from '../../i18n/translator.ts';
import { isCurrentNav } from './navCurrent.ts';
import { NavIcon } from './NavIcon.tsx';
import { ARTICLE, BELL, BOOKMARK, FEED, GEAR, HEART, HOME, MAIL, PLUS, SEARCH } from './navIcons.ts';

type Props = {
  isLoggedIn?: boolean;
  locale: InstanceLocale;
  currentPath?: string;
  siteName?: string;
};

const ITEM_CLASS =
  'relative flex h-9 items-center justify-center gap-2.5 rounded-nav px-2.5 text-[14px] font-medium touch:h-11 lg:justify-start';

const BADGE_CLASS =
  'pointer-events-none absolute right-0 top-0 h-[18px] min-w-[18px] rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-[18px] text-canvas lg:static lg:ml-auto';

export const Sidebar: FC<Props> = ({ isLoggedIn = false, locale, currentPath, siteName = 'iori' }) => {
  const t = createTranslator(locale);
  const items = [
    { href: '/', label: t('nav.home'), icon: HOME },
    { href: '/notifications', label: t('nav.notifications'), icon: BELL, badge: 'notification' },
    ...(isLoggedIn
      ? [
        { href: '/messages', label: t('nav.messages'), icon: MAIL, badge: 'message' },
        { href: '/likes', label: t('nav.likes'), icon: HEART },
        { href: '/bookmarks', label: t('nav.bookmarks'), icon: BOOKMARK },
        { href: '/feeds', label: t('nav.feeds'), icon: FEED },
        { href: '/articles', label: t('nav.articles'), icon: ARTICLE },
        { href: '/search', label: t('nav.search'), icon: SEARCH },
        { href: '/settings', label: t('nav.settings'), icon: GEAR },
      ]
      : []),
  ];
  return (
    <aside class='fixed inset-y-0 left-0 hidden w-[60px] flex-col gap-3 overflow-y-auto px-2 py-4 md:flex lg:w-[216px] lg:px-3'>
      <a href='/' class='hidden truncate px-2.5 text-[15px] font-bold text-ink lg:block'>{siteName}</a>
      <a
        href={isLoggedIn ? '/#post-modal' : '/sign-in'}
        aria-label={t('nav.post')}
        title={t('nav.post')}
        class='flex h-9 flex-shrink-0 items-center justify-center gap-2 rounded-md bg-ink text-[14px] font-medium text-canvas touch:h-11 hover:opacity-85'
      >
        <NavIcon paths={PLUS} class='h-[18px] w-[18px]' />
        <span class='hidden lg:inline'>{t('nav.post')}</span>
      </a>
      <nav aria-label={t('nav.main')} class='flex flex-col gap-0.5'>
        {items.map((item) => {
          const current = isCurrentNav(item.href, currentPath);
          return (
            <a
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={current ? 'page' : undefined}
              title={item.label}
              class={`${ITEM_CLASS} ${current ? 'bg-wash text-ink' : 'text-muted hover:bg-wash hover:text-ink'}`}
            >
              <NavIcon paths={item.icon} class='h-[18px] w-[18px]' />
              <span class='hidden truncate lg:inline'>{item.label}</span>
              {item.badge === 'notification' && (
                <span data-notification-badge hidden aria-label='未読の通知' class={BADGE_CLASS} />
              )}
              {item.badge === 'message' && (
                <span data-dm-badge hidden aria-label='未読のメッセージ' class={BADGE_CLASS} />
              )}
            </a>
          );
        })}
      </nav>
      {isLoggedIn && (
        <a
          data-sidebar-account
          hidden
          href='/settings'
          aria-label={t('nav.profile')}
          title={t('nav.profile')}
          class='mt-auto block flex-shrink-0 rounded-nav text-muted hover:bg-wash hover:text-ink'
        >
          <span class='flex h-11 items-center justify-center gap-2.5 px-2 lg:justify-start'>
            <img data-sidebar-avatar alt='' class='h-7 w-7 flex-shrink-0 rounded-full bg-surface object-cover' />
            <span data-sidebar-name class='hidden truncate text-[14px] font-medium lg:inline' />
          </span>
        </a>
      )}
    </aside>
  );
};
