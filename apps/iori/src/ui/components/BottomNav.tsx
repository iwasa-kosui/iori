import type { FC } from 'hono/jsx';

import type { InstanceLocale } from '../../domain/instanceSettings/instanceSettings.ts';
import { createTranslator } from '../../i18n/translator.ts';
import { WithMessageBadge } from './MessageBadge.tsx';
import { isCurrentNav } from './navCurrent.ts';
import { NavIcon } from './NavIcon.tsx';
import { ARTICLE, BELL, HEART, HOME, MAIL, PLUS } from './navIcons.ts';
import { WithNotificationBadge } from './NotificationBadge.tsx';

type Props = {
  isLoggedIn?: boolean;
  locale: InstanceLocale;
  currentPath?: string;
};

export const BottomNav: FC<Props> = ({ isLoggedIn = false, locale, currentPath }) => {
  const t = createTranslator(locale);
  const items = [
    { href: '/', label: t('nav.home'), icon: HOME },
    { href: '/notifications', label: t('nav.notifications'), icon: BELL, badge: 'notification' },
    ...(isLoggedIn ? [{ href: '/messages', label: t('nav.messages'), icon: MAIL, badge: 'message' }] : []),
    { href: isLoggedIn ? '/#post-modal' : '/sign-in', label: t('nav.post'), icon: PLUS },
    ...(isLoggedIn
      ? [
        { href: '/likes', label: t('nav.likes'), icon: HEART },
        { href: '/articles', label: t('nav.articles'), icon: ARTICLE },
      ]
      : []),
  ];
  return (
    <nav
      aria-label={t('nav.main')}
      class='fixed bottom-0 left-0 right-0 z-40 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden'
    >
      <div class='flex h-14 items-center justify-around'>
        {items.map((item) => {
          const current = isCurrentNav(item.href, currentPath);
          const icon = <NavIcon paths={item.icon} class='h-6 w-6' />;
          return (
            <a
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={current ? 'page' : undefined}
              class={`flex h-full flex-1 flex-col items-center justify-center ${current ? 'text-ink' : 'text-faint'}`}
            >
              {item.badge === 'notification'
                ? <WithNotificationBadge>{icon}</WithNotificationBadge>
                : item.badge === 'message'
                ? <WithMessageBadge>{icon}</WithMessageBadge>
                : icon}
            </a>
          );
        })}
      </div>
    </nav>
  );
};
