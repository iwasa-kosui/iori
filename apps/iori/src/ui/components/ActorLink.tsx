import type { Account } from '../../adaptor/mastodon/entities.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { accountHandle, isLocalAccount } from '../api/status.ts';
import { knownContent } from '../router/knownContent.ts';

export const ActorLink = ({ account }: { account: Account }) => {
  const handle = accountHandle(account);

  const logoUrl = safeUrl(account.avatar);

  return (
    <a
      href={isLocalAccount(account) ? safeUrl(account.uri) : `/remote-users/${account.id}`}
      onClickCapture={() => knownContent.rememberAccount(account)}
      class='flex items-center gap-2 rounded-xl p-2 hover:bg-field'
    >
      <div class='flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-line text-xs font-semibold text-ink'>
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
