import type { FC } from 'hono/jsx';

import type { InstanceLocale } from '../../domain/instanceSettings/instanceSettings.ts';
import { createTranslator } from '../../i18n/translator.ts';
import { BOTTOM_BAR_ATTRIBUTE } from '../keyboard/attributes.ts';
import { NavBadge, type NavBadgeKind } from './NavBadge.tsx';
import { isCurrentNav } from './navCurrent.ts';
import { NavIcon } from './NavIcon.tsx';
import { BELL, HOME, MAIL, PLUS, SEARCH, SETTINGS } from './navIcons.ts';

type Props = {
  isLoggedIn?: boolean;
  locale: InstanceLocale;
  currentPath?: string;
};

type Item = Readonly<{ href: string; label: string; icon: readonly string[]; badge?: NavBadgeKind }>;

/** 下部メニューと、浮いた投稿ボタン */
export const BottomNav: FC<Props> = ({ isLoggedIn = false, locale, currentPath }) => {
  const t = createTranslator(locale);
  const items: readonly Item[] = [
    { href: '/', label: t('nav.home'), icon: HOME },
    { href: '/notifications', label: t('nav.notifications'), icon: BELL, badge: 'notification' },
    ...(isLoggedIn
      ? [
        { href: '/search', label: t('nav.search'), icon: SEARCH },
        { href: '/messages', label: t('nav.messages'), icon: MAIL, badge: 'message' as const },
        { href: '/settings', label: t('nav.settings'), icon: SETTINGS },
      ]
      : []),
  ];
  return (
    <>
      <nav aria-label={t('nav.main')} class='tab-bar glass' data-glass-bend {...{ [BOTTOM_BAR_ATTRIBUTE]: '' }}>
        {items.map((item) => (
          <a key={item.href} href={item.href} aria-current={isCurrentNav(item.href, currentPath) ? 'page' : undefined}>
            <NavIcon paths={item.icon} class='h-6 w-6' />
            <span class='sr-only'>{item.label}</span>
            {item.badge !== undefined && <NavBadge kind={item.badge} />}
          </a>
        ))}
      </nav>
      {isLoggedIn && (
        <a href='/#post-modal' aria-label={t('nav.post')} class='fab glass' data-glass-bend>
          <NavIcon paths={PLUS} class='h-[26px] w-[26px]' />
        </a>
      )}
    </>
  );
};
