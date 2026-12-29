export const isCurrentNav = (href: string, pathname: string | undefined): boolean =>
  pathname !== undefined && (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));
