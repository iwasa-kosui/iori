import type { IoriBlueskyChatConvoBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { safeAbsoluteUrl } from '../../helper/safeUrl.ts';
import { chatConvoPath, convoTitle, formatChatTime, lastMessageSummary } from '../hooks/blueskyChat.ts';
import { listRowClass, listRowHoverClass, postAvatarClass } from './styles.ts';

type Props = Readonly<{ convo: IoriBlueskyChatConvoBody; now: number; onOpen: () => void }>;

export const BlueskyChatConvoRow = ({ convo, now, onOpen }: Props) => {
  const peer = convo.peers[0];
  const title = convoTitle(convo.peers);
  const avatar = safeAbsoluteUrl(peer?.avatar);
  const sentAt = convo.lastMessage?.sentAt ?? null;
  return (
    <a
      href={chatConvoPath(convo.id)}
      onClickCapture={onOpen}
      data-testid='bluesky-chat-convo'
      class={`${listRowClass} ${convo.unreadCount > 0 ? 'bg-field' : listRowHoverClass}`}
    >
      <span class={postAvatarClass}>
        {avatar === undefined
          ? title.charAt(0).toUpperCase()
          : <img src={avatar} alt='' class='h-11 w-11 rounded-full object-cover' loading='lazy' />}
      </span>
      <span class='min-w-0 flex-1'>
        <span class='flex items-baseline gap-x-1.5'>
          <span class='min-w-0 truncate font-bold text-ink'>{title}</span>
          {peer !== undefined && (
            <span class='min-w-0 flex-[0_100_auto] truncate text-sm text-muted'>@{peer.handle}</span>
          )}
          {convo.muted && <span class='flex-shrink-0 text-xs text-muted'>ミュート中</span>}
          {sentAt !== null && (
            <time dateTime={new Date(sentAt).toISOString()} class='ml-auto flex-shrink-0 pl-2 text-sm text-muted'>
              {formatChatTime(sentAt, now)}
            </time>
          )}
        </span>
        <span class='mt-0.5 flex items-center gap-2'>
          <span
            class={`min-w-0 flex-1 truncate text-sm ${convo.unreadCount > 0 ? 'font-semibold text-ink' : 'text-muted'}`}
          >
            {lastMessageSummary(convo.lastMessage)}
          </span>
          {convo.unreadCount > 0 && (
            <span class='nav-count flex-shrink-0'>
              {convo.unreadCount}
              <span class='sr-only'>件の未読</span>
            </span>
          )}
        </span>
      </span>
    </a>
  );
};
