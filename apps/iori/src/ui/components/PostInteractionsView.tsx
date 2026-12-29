import type { Child } from 'hono/jsx';

import type {
  IoriInteractionAccount,
  IoriStatusInteractionsResponse,
} from '../../adaptor/routes/workerIoriActionsRouter.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { hasInteractions, interactionAccountLink } from './postInteractions.ts';

const rowClass = 'flex min-w-0 items-center gap-2 rounded-xl px-2 py-1';

const AccountRow = ({ account }: Readonly<{ account: IoriInteractionAccount }>) => {
  const avatar = safeAbsoluteUrl(account.avatar);
  const link = interactionAccountLink(account);
  const body = (
    <>
      <span class='w-7 h-7 rounded-full bg-line flex items-center justify-center text-ink font-semibold text-xs flex-shrink-0 overflow-hidden'>
        {avatar === undefined
          ? account.acct.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='w-7 h-7 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex flex-wrap items-baseline gap-x-2'>
        <span class='text-sm font-semibold text-ink truncate'>{account.display_name}</span>
        <span class='text-xs text-muted truncate'>@{account.acct}</span>
      </span>
    </>
  );
  return (
    <li>
      {link === undefined
        ? <span class={rowClass}>{body}</span>
        : (
          <a
            href={link.href}
            {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            class={`${rowClass} hover:bg-paper`}
          >
            {body}
          </a>
        )}
    </li>
  );
};

const Group = (
  { label, accounts }: Readonly<{ label: Child; accounts: readonly IoriInteractionAccount[] }>,
) =>
  accounts.length === 0 ? null : (
    <details class='group'>
      <summary class='min-h-10 cursor-pointer select-none py-2 text-sm text-muted hover:text-ink touch:min-h-11'>
        {label}
        <span class='ml-1 text-xs'>{accounts.length}</span>
      </summary>
      <ul class='mt-2 mb-1 space-y-0.5'>
        {accounts.map((account) => <AccountRow key={`${account.acct}`} account={account} />)}
      </ul>
    </details>
  );

type Props = Readonly<{ interactions: IoriStatusInteractionsResponse | null }>;

export const PostInteractionsView = ({ interactions }: Props) => {
  if (interactions === null || !hasInteractions(interactions)) return null;
  return (
    <section aria-label='この投稿への反応' class='mb-3 flex flex-wrap items-start gap-x-4 px-4'>
      <Group label='リポスト' accounts={interactions.reblogged_by} />
      <Group label='いいね' accounts={interactions.favourited_by} />
      {interactions.reactions.map((reaction) => {
        const emojiUrl = safeAbsoluteUrl(reaction.url);
        return (
          <Group
            key={reaction.name}
            label={emojiUrl === undefined
              ? reaction.name
              : (
                <img
                  src={emojiUrl}
                  alt={reaction.name}
                  title={reaction.name}
                  class='inline-block w-4 h-4 object-contain'
                />
              )}
            accounts={reaction.accounts}
          />
        );
      })}
    </section>
  );
};
