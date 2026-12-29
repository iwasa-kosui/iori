export type NavBadgeKind = 'notification' | 'message';

/** 件数は、notificationBadge のスクリプトが書き込む。リンクには aria-label を付けず、件数を読み上げに含める */
export const NavBadge = ({ kind }: Readonly<{ kind: NavBadgeKind }>) => (
  <>
    <span
      hidden
      class='nav-count'
      {...(kind === 'notification' ? { 'data-notification-badge': true } : { 'data-dm-badge': true })}
    />
    <span class='nav-count-suffix sr-only'>件の未読</span>
  </>
);
