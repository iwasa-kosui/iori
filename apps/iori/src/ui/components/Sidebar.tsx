import type { FC } from 'hono/jsx';

import type { InstanceLocale } from '../../domain/instanceSettings/instanceSettings.ts';
import { createTranslator } from '../../i18n/translator.ts';
import { HELP_ATTRIBUTE } from '../keyboard/attributes.ts';
import { NavBadge, type NavBadgeKind } from './NavBadge.tsx';
import { isCurrentNav } from './navCurrent.ts';
import { NavIcon } from './NavIcon.tsx';
import { ARTICLE, BELL, BOOKMARK, FEDERATED, FEED, HEART, HOME, MAIL, SEARCH, SETTINGS } from './navIcons.ts';
import { primaryButtonClass, wideButtonClass } from './styles.ts';

type Props = {
  isLoggedIn?: boolean;
  locale: InstanceLocale;
  currentPath?: string;
  siteName?: string;
};

type Item = Readonly<{ href: string; label: string; icon: readonly string[]; badge?: NavBadgeKind }>;

export const Sidebar: FC<Props> = ({ isLoggedIn = false, locale, currentPath, siteName = 'iori' }) => {
  const t = createTranslator(locale);
  const items: readonly Item[] = [
    { href: '/', label: t('nav.home'), icon: HOME },
    { href: '/notifications', label: t('nav.notifications'), icon: BELL, badge: 'notification' },
    ...(isLoggedIn
      ? [
        { href: '/messages', label: t('nav.messages'), icon: MAIL, badge: 'message' as const },
        { href: '/likes', label: t('nav.likes'), icon: HEART },
        { href: '/bookmarks', label: t('nav.bookmarks'), icon: BOOKMARK },
        { href: '/feeds', label: t('nav.feeds'), icon: FEED },
        { href: '/articles', label: t('nav.articles'), icon: ARTICLE },
        { href: '/federated', label: t('pageTitle.federatedTimeline'), icon: FEDERATED },
        { href: '/search', label: t('nav.search'), icon: SEARCH },
        { href: '/settings', label: t('nav.settings'), icon: SETTINGS },
      ]
      : []),
  ];
  return (
    <aside class='side'>
      <a href='/' class='flex-shrink-0 truncate px-3 pb-4 text-[22px] font-bold text-ink'>{siteName}</a>
      <nav aria-label={t('nav.main')} class='flex flex-col'>
        {items.map((item) => {
          const current = isCurrentNav(item.href, currentPath);
          return (
            <a
              key={item.href}
              href={item.href}
              aria-current={current ? 'page' : undefined}
              class={`flex h-11 flex-shrink-0 items-center gap-3.5 rounded-xl px-3 hover:bg-paper/70 ${
                current ? 'font-bold text-ink [&_svg]:stroke-[2.2]' : 'text-muted'
              }`}
            >
              <NavIcon paths={item.icon} class='h-[22px] w-[22px]' />
              <span class='min-w-0 truncate'>{item.label}</span>
              {item.badge !== undefined && <NavBadge kind={item.badge} />}
            </a>
          );
        })}
      </nav>
      {isLoggedIn && (
        <>
          <a href='/#post-modal' class={`${primaryButtonClass} ${wideButtonClass} mt-4`}>{t('nav.post')}</a>
          <div class='mt-auto flex-shrink-0 pt-4'>
            <button
              type='button'
              class='flex min-h-10 w-full items-center rounded-xl px-3 text-left text-sm text-muted touch:hidden hover:bg-paper/70'
              {...{ [HELP_ATTRIBUTE]: '' }}
            >
              キーボードショートカット
            </button>
          </div>
          <a
            data-sidebar-account
            hidden
            href='/settings'
            class='block flex-shrink-0 rounded-[14px] hover:bg-paper/70'
          >
            <span class='flex items-center gap-2.5 px-2.5 py-2'>
              <img
                data-sidebar-avatar
                alt=''
                class='h-[38px] w-[38px] flex-shrink-0 rounded-full bg-line object-cover'
              />
              <span class='min-w-0 leading-[1.3]'>
                <span data-sidebar-name class='block truncate font-bold text-ink' />
                <span data-sidebar-handle class='block truncate text-sm text-muted' />
              </span>
            </span>
          </a>
        </>
      )}
    </aside>
  );
};
