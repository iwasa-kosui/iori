import type { Account } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { accountHandle, isLocalAccount } from '../api/status.ts';

export const ActorLink = ({ account }: { account: Account }) => {
  const handle = accountHandle(account);

  const logoUrl = safeUrl(account.avatar);

  return (
    <a
      href={isLocalAccount(account) ? safeUrl(account.uri) : `/remote-users/${account.id}`}
      class='flex items-center gap-2 p-2 rounded-md hover:bg-surface transition-colors'
    >
      <div class='w-8 h-8 rounded-full bg-surface flex items-center justify-center text-ink text-xs font-semibold flex-shrink-0'>
        {logoUrl
          ? (
            <img
              src={logoUrl}
              alt=''
              class='w-8 h-8 rounded-full object-cover'
            />
          )
          : (
            handle.charAt(0).toUpperCase()
          )}
      </div>
      <span class='text-sm text-ink truncate'>
        {handle}
      </span>
    </a>
  );
};
