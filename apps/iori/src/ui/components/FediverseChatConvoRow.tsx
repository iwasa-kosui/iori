import type { IoriFediverseConversationBody } from '../../adaptor/routes/workerIoriFediverseConversationsRouter.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { formatChatTime } from '../hooks/blueskyChat.ts';
import {
  fediverseChatPath,
  fediverseConversationTitle,
  fediverseLastMessageSummary,
} from '../hooks/fediverseConversation.ts';

type Props = Readonly<{ conversation: IoriFediverseConversationBody; now: number }>;

export const FediverseChatConvoRow = ({ conversation, now }: Props) => {
  const [peer] = conversation.peers;
  const title = fediverseConversationTitle(conversation.peers);
  const avatar = safeAbsoluteUrl(peer?.avatar);
  const sentAt = conversation.lastMessage?.sentAt ?? null;
  return (
    <a
      href={fediverseChatPath(conversation.key)}
      data-testid='fediverse-chat-convo'
      class='flex items-center gap-3 border-b border-line py-3 hover:bg-surface'
    >
      <span class='w-10 h-10 rounded-full bg-surface flex items-center justify-center text-ink font-semibold text-sm flex-shrink-0 overflow-hidden'>
        {avatar === undefined
          ? title.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='w-10 h-10 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex items-baseline gap-x-2'>
          <span class='font-semibold text-ink truncate'>{title}</span>
          {peer !== undefined && conversation.peers.length === 1 && (
            <span class='text-sm text-muted truncate'>@{peer.acct}</span>
          )}
        </span>
        <span
          class={`block mt-1 text-sm truncate ${
            conversation.unreadCount > 0
              ? 'font-semibold text-ink'
              : 'text-muted'
          }`}
        >
          {conversation.lastMessage?.own === true ? 'あなた: ' : ''}
          {fediverseLastMessageSummary(conversation.lastMessage)}
        </span>
      </span>
      <span class='flex flex-col items-end gap-1 flex-shrink-0'>
        {sentAt !== null && (
          <time
            dateTime={new Date(sentAt).toISOString()}
            class='text-xs text-muted'
          >
            {formatChatTime(sentAt, now)}
          </time>
        )}
        {conversation.unreadCount > 0 && (
          <span
            aria-label='未読のメッセージ'
            class='min-w-[1.25rem] h-5 px-1.5 rounded-full bg-accent text-canvas text-xs font-bold leading-5 text-center'
          >
            {conversation.unreadCount}
          </span>
        )}
      </span>
    </a>
  );
};
