import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type {
  IoriFediverseConversationBody,
  IoriFediverseConversationPeerBody,
  IoriFediverseConversationsResponse,
} from '../../adaptor/routes/workerIoriFediverseConversationsRouter.ts';
import { safeUrl } from '../../helper/safeUrl.ts';
import { isConversationUnavailable } from '../api/blueskyChatClient.ts';
import {
  fetchFediverseConversation,
  fetchFediverseConversations,
  fetchFediverseMessages,
  markFediverseConversationRead,
  sendFediverseMessage,
} from '../api/fediverseConversationClient.ts';
import { MESSAGES_READ_EVENT } from '../api/messageBadge.ts';
import { BlueskyChatComposer } from '../components/BlueskyChatComposer.tsx';
import { FediverseChatConvoRow } from '../components/FediverseChatConvoRow.tsx';
import { FediverseChatMessageItem } from '../components/FediverseChatMessageItem.tsx';
import { FediverseNewConversation } from '../components/FediverseNewConversation.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { listCardClass, secondaryButtonClass } from '../components/styles.ts';
import { showToast } from '../components/toast.ts';
import { CHAT_REFRESH_FAILED_MESSAGE } from '../hooks/blueskyChat.ts';
import { ChatLog } from '../hooks/chatLog.ts';
import {
  FEDIVERSE_ENCRYPTION_NOTICE,
  fediverseConversationTitle,
  fediverseErrorMessageOf,
  fediverseRemainingCharacters,
  hasIncomingFediverseMessage,
  isFediverseSendable,
  isOwnFediverseMessage,
  mergeFediverseConversations,
  mergeFediverseMessages,
  prependOlderFediverseMessages,
} from '../hooks/fediverseConversation.ts';
import { isNearLatestMessage, useLatestMessageScroll } from '../hooks/useLatestMessageScroll.ts';
import { draftSending, type SentDraft } from '../router/draftSending.ts';
import { savedKind } from '../router/screenStore.ts';
import { useDraftSending } from '../router/useDraftSending.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { useSendFailure } from '../router/useSendFailure.ts';

const POLL_INTERVAL_MS = 15 * 1000;

const notifyRead = (): void => {
  window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
};

type ConversationList = Readonly<{
  conversations: readonly IoriFediverseConversationBody[];
  cursor: string | undefined;
}>;

const listKind = savedKind<ConversationList | null>({
  scope: 'path',
  countOf: (list) => list?.conversations.length ?? 0,
  toSaved: (list) => list ?? undefined,
});

/** 続きまで読み込んだ一覧は、最新のページの分だけを新しくする */
const refreshedList = (
  shown: ConversationList | null,
  { conversations, cursor }: IoriFediverseConversationsResponse,
): ConversationList =>
  shown === null || cursor === null || shown.conversations.length <= conversations.length
    ? { conversations: mergeFediverseConversations([], conversations), cursor: cursor ?? undefined }
    : { conversations: mergeFediverseConversations(conversations, shown.conversations), cursor: shown.cursor };

const withoutUnread = (list: ConversationList | null, key: string): ConversationList | null =>
  list && {
    ...list,
    conversations: list.conversations.map((conversation) =>
      conversation.key === key ? { ...conversation, unreadCount: 0 } : conversation
    ),
  };

export const FediverseConversationSection = () => {
  const [list, setList] = useScreenState<ConversationList | null>('messages:fediverse', () => null, listKind);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const load = async () => {
      try {
        const page = await fetchFediverseConversations();
        setList((prev) => refreshedList(prev, page));
      } catch (cause) {
        console.error('Failed to load Fediverse conversations:', cause);
        if (isConversationUnavailable(cause)) setList(null);
        setError(fediverseErrorMessageOf(cause));
      }
    };
    void load();
  }, []);

  const loadMore = async () => {
    const cursor = list?.cursor;
    if (cursor === undefined || isLoadingMoreRef.current) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const page = await fetchFediverseConversations(cursor);
      setList((prev) => ({
        conversations: mergeFediverseConversations(prev?.conversations ?? [], page.conversations),
        cursor: page.cursor === null || page.cursor === cursor ? undefined : page.cursor,
      }));
    } catch (cause) {
      console.error('Failed to load more Fediverse conversations:', cause);
      setError(fediverseErrorMessageOf(cause));
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  };

  const now = Date.now();

  return (
    <section class='space-y-3' data-testid='fediverse-section'>
      <FediverseNewConversation />
      {error !== null && <Notice tone='error'>{error}</Notice>}
      {list === null
        ? error === null && <Loading />
        : (
          <>
            {list.conversations.length > 0 && (
              <div class={listCardClass}>
                {list.conversations.map((conversation) => (
                  <FediverseChatConvoRow
                    key={conversation.key}
                    conversation={conversation}
                    now={now}
                    onOpen={() => setList((prev) => withoutUnread(prev, conversation.key))}
                  />
                ))}
              </div>
            )}
            {list.conversations.length === 0 && <EmptyText>まだ会話がありません</EmptyText>}
            {list.cursor !== undefined && (
              <div class='text-center'>
                <button type='button' onClick={loadMore} disabled={isLoadingMore} class={secondaryButtonClass}>
                  {isLoadingMore ? '読み込み中...' : 'さらに読み込む'}
                </button>
              </div>
            )}
          </>
        )}
    </section>
  );
};

const PeerLink = ({ peer }: Readonly<{ peer: IoriFediverseConversationPeerBody }>) => {
  const label = peer.displayName.trim() === '' ? peer.acct : peer.displayName;
  const path = safeUrl(peer.path);
  const content = (
    <>
      {label}
      <span class='ml-2 text-sm font-normal text-muted'>@{peer.acct}</span>
    </>
  );
  return path === undefined ? <span>{content}</span> : <a href={path} class='hover:underline'>{content}</a>;
};

type FediverseChat = Readonly<{
  conversation: IoriFediverseConversationBody;
  viewerAccountId: string;
  log: ChatLog<Status>;
}>;

const chatKind = savedKind<FediverseChat | null>({
  countOf: (chat) => chat?.log.messages.length ?? 0,
  toSaved: (chat) => chat ?? undefined,
});

const messageId = (message: Status): string => message.id;

const mergedMessages = (existing: readonly Status[], incoming: readonly Status[]): readonly Status[] =>
  mergeFediverseMessages(existing, incoming).messages;

const withMessages = (chat: FediverseChat | null, incoming: readonly Status[]): FediverseChat | null =>
  chat && { ...chat, log: { ...chat.log, messages: mergedMessages(chat.log.messages, incoming) } };

export const FediverseConversationPage = ({ conversationKey }: Readonly<{ conversationKey: string }>) => {
  const [chat, setChat] = useScreenState<FediverseChat | null>('chat:fediverse', () => null, chatKind);
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const [hadChat] = useState(chat !== null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [text, setText] = useScreenState('chat:text', () => '');
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const isLoadingOlderRef = useRef(false);
  const { isShown } = useScreenNavigation();
  const reportFailure = useSendFailure();
  const showLatest = useLatestMessageScroll(chat?.log.messages);
  const draftName = `chat:fediverse:${conversationKey}`;
  const sending = useDraftSending(draftName, (message: Status) => {
    showLatest();
    setChat((prev) => withMessages(prev, [message]));
    setText('');
  });
  const isSending = sending.isSending;
  const isLoaded = chat !== null;

  const markRead = useCallback(async () => {
    // 見る前に離れた会話は、未読のまま残す
    if (!isShown()) return;
    try {
      await markFediverseConversationRead(conversationKey);
      setChat((prev) => prev && { ...prev, conversation: { ...prev.conversation, unreadCount: 0 } });
      notifyRead();
    } catch (cause) {
      console.error('Failed to mark the Fediverse conversation as read:', cause);
    }
  }, [conversationKey]);

  useEffect(() => {
    const load = async () => {
      try {
        const [{ conversation, viewerAccountId }, page] = await Promise.all([
          fetchFediverseConversation(conversationKey),
          fetchFediverseMessages(conversationKey),
        ]);
        const shown = chatRef.current?.log.messages;
        const hasNew = shown?.at(-1)?.id !== page.messages.at(-1)?.id;
        if (shown === undefined || (hasNew && isNearLatestMessage())) showLatest();
        setChat((prev) => ({
          conversation,
          viewerAccountId,
          log: ChatLog.refresh(prev?.log, page, messageId, mergedMessages),
        }));
        if (conversation.unreadCount > 0) void markRead();
      } catch (cause) {
        console.error('Failed to load the Fediverse conversation:', cause);
        if (isConversationUnavailable(cause)) setChat(null);
        if (!hadChat || isConversationUnavailable(cause)) setLoadError(fediverseErrorMessageOf(cause));
        else if (isShown()) showToast(CHAT_REFRESH_FAILED_MESSAGE, 'error');
      }
    };
    void load();
  }, [conversationKey, markRead]);

  useEffect(() => {
    if (!isLoaded) return;
    const poll = async () => {
      if (document.hidden || draftSending.isSending(draftName)) return;
      try {
        const page = await fetchFediverseMessages(conversationKey);
        const current = chatRef.current;
        if (!isShown() || current == null) return;
        const { added } = mergeFediverseMessages(current.log.messages, page.messages);
        if (added.length > 0 && isNearLatestMessage()) showLatest();
        setChat((prev) => withMessages(prev, page.messages));
        if (hasIncomingFediverseMessage(added, current.viewerAccountId)) void markRead();
      } catch (cause) {
        console.error('Failed to refresh the Fediverse conversation:', cause);
        if (!isConversationUnavailable(cause)) return;
        setChat(null);
        setLoadError(fediverseErrorMessageOf(cause));
      }
    };
    const timer = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    const onVisibilityChange = () => void poll();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [conversationKey, isLoaded, markRead]);

  const loadOlder = async () => {
    const olderCursor = chat?.log.olderCursor;
    if (olderCursor === undefined || isLoadingOlderRef.current) return;
    isLoadingOlderRef.current = true;
    setIsLoadingOlder(true);
    setActionError(null);
    try {
      const page = await fetchFediverseMessages(conversationKey, olderCursor);
      setChat((prev) =>
        prev && { ...prev, log: ChatLog.withOlder(prev.log, page, olderCursor, prependOlderFediverseMessages) }
      );
    } catch (cause) {
      console.error('Failed to load older Fediverse messages:', cause);
      setActionError(fediverseErrorMessageOf(cause));
    } finally {
      isLoadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  };

  const send = async () => {
    if (!isFediverseSendable(text, false) || !sending.start()) return;
    setActionError(null);
    let sent: SentDraft<Status> | undefined;
    try {
      sent = { value: (await sendFediverseMessage(conversationKey, text.trim())).message };
    } catch (cause) {
      console.error('Failed to send the Fediverse message:', cause);
      reportFailure(fediverseErrorMessageOf(cause), setActionError);
    } finally {
      sending.finish(sent);
    }
  };

  const back = { href: '/messages', label: 'メッセージ' };

  if (loadError !== null) {
    return (
      <>
        <PageHeader title='メッセージ' back={back} />
        <Notice tone='error'>{loadError}</Notice>
      </>
    );
  }
  if (chat === null) return <Loading />;

  const { conversation, viewerAccountId, log: { messages, olderCursor } } = chat;

  const now = Date.now();

  return (
    <div class='chat'>
      <PageHeader
        back={back}
        title={conversation.peers.length === 0
          ? fediverseConversationTitle(conversation.peers)
          : conversation.peers.map((peer) => (
            <span key={peer.actorUri} class='block truncate'>
              <PeerLink peer={peer} />
            </span>
          ))}
      />
      {olderCursor !== undefined && (
        <div class='mb-4 text-center'>
          <button type='button' onClick={loadOlder} disabled={isLoadingOlder} class={secondaryButtonClass}>
            {isLoadingOlder ? '読み込み中...' : '以前のメッセージを読み込む'}
          </button>
        </div>
      )}
      {messages.length === 0
        ? <EmptyText>まだメッセージはありません</EmptyText>
        : (
          <ul class='mb-4 space-y-2'>
            {messages.map((message) => (
              <FediverseChatMessageItem
                key={message.id}
                message={message}
                own={isOwnFediverseMessage(message, viewerAccountId)}
                now={now}
              />
            ))}
          </ul>
        )}
      <BlueskyChatComposer
        text={text}
        isSending={isSending}
        canSend={isFediverseSendable(text, isSending)}
        error={actionError}
        remaining={fediverseRemainingCharacters(text)}
        notice={FEDIVERSE_ENCRYPTION_NOTICE}
        testId='fediverse-chat-remaining'
        onChange={setText}
        onSend={() => void send()}
      />
    </div>
  );
};
