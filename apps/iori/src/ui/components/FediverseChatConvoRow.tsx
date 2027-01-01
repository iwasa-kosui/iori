import type { IoriFediverseConversationBody } from '../../adaptor/routes/workerIoriFediverseConversationsRouter.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { formatChatTime } from '../hooks/blueskyChat.ts';
import {
  fediverseChatPath,
  fediverseConversationTitle,
  fediverseLastMessageSummary,
} from '../hooks/fediverseConversation.ts';
import { listRowClass, listRowHoverClass, postAvatarClass } from './styles.ts';

type Props = Readonly<{ conversation: IoriFediverseConversationBody; now: number; onOpen: () => void }>;

export const FediverseChatConvoRow = ({ conversation, now, onOpen }: Props) => {
  const [peer] = conversation.peers;
  const title = fediverseConversationTitle(conversation.peers);
  const avatar = safeAbsoluteUrl(peer?.avatar);
  const sentAt = conversation.lastMessage?.sentAt ?? null;
  return (
    <a
      href={fediverseChatPath(conversation.key)}
      onClickCapture={onOpen}
      data-testid='fediverse-chat-convo'
      class={`${listRowClass} ${conversation.unreadCount > 0 ? 'bg-field' : listRowHoverClass}`}
    >
      <span class={postAvatarClass}>
        {avatar === undefined
          ? title.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='h-11 w-11 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex items-baseline gap-x-1.5'>
          <span class='min-w-0 truncate font-bold text-ink'>{title}</span>
          {peer !== undefined && conversation.peers.length === 1 && (
            <span class='min-w-0 flex-[0_100_auto] truncate text-sm text-muted'>@{peer.acct}</span>
          )}
          {sentAt !== null && (
            <time dateTime={new Date(sentAt).toISOString()} class='ml-auto flex-shrink-0 pl-2 text-sm text-muted'>
              {formatChatTime(sentAt, now)}
            </time>
          )}
        </span>
        <span class='mt-0.5 flex items-center gap-2'>
          <span
            class={`min-w-0 flex-1 truncate text-sm ${
              conversation.unreadCount > 0 ? 'font-semibold text-ink' : 'text-muted'
            }`}
          >
            {conversation.lastMessage?.own === true ? 'あなた: ' : ''}
            {fediverseLastMessageSummary(conversation.lastMessage)}
          </span>
          {conversation.unreadCount > 0 && (
            <span class='nav-count flex-shrink-0'>
              {conversation.unreadCount}
              <span class='sr-only'>件の未読</span>
            </span>
          )}
        </span>
      </span>
    </a>
  );
};
