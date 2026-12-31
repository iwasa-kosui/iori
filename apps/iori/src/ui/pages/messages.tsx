import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type {
  IoriBlueskyChatConvoBody,
  IoriBlueskyChatConvosResponse,
  IoriBlueskyChatMessageBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyProfilePathOf } from '../../helper/blueskyUrl.ts';
import {
  acceptBlueskyChatConvo,
  fetchBlueskyChatConvo,
  fetchBlueskyChatConvos,
  fetchBlueskyChatMessages,
  isConversationUnavailable,
  markBlueskyChatRead,
  sendBlueskyChatMessage,
} from '../api/blueskyChatClient.ts';
import { fetchBlueskyCredential } from '../api/blueskyCredentialClient.ts';
import { fetchUnreadMessagesBySource, MESSAGES_READ_EVENT, type UnreadMessages } from '../api/messageBadge.ts';
import { BlueskyChatComposer } from '../components/BlueskyChatComposer.tsx';
import { BlueskyChatConvoRow } from '../components/BlueskyChatConvoRow.tsx';
import { BlueskyChatMessageItem } from '../components/BlueskyChatMessageItem.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import {
  cardClass,
  listCardClass,
  primaryButtonClass,
  secondaryButtonClass,
  sectionHeadingClass,
} from '../components/styles.ts';
import { TabList, tabPanelProps, useTabParam } from '../components/Tabs.tsx';
import { showToast } from '../components/toast.ts';
import { appendUniqueById } from '../hooks/appendUnique.ts';
import {
  CHAT_REFRESH_FAILED_MESSAGE,
  chatErrorMessageOf,
  chatRouteOfPath,
  convoTitle,
  isOwnMessage,
  isSendable,
  latestMessageId,
  mergeMessages,
  prependOlderMessages,
  splitConvos,
} from '../hooks/blueskyChat.ts';
import { ChatLog } from '../hooks/chatLog.ts';
import { isNearLatestMessage, useLatestMessageScroll } from '../hooks/useLatestMessageScroll.ts';
import { draftSending, type SentDraft } from '../router/draftSending.ts';
import type { ScreenProps } from '../router/screen.ts';
import { savedKind } from '../router/screenStore.ts';
import { useDraftSending } from '../router/useDraftSending.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { useSendFailure } from '../router/useSendFailure.ts';
import { FediverseConversationPage, FediverseConversationSection } from './fediverseMessages.tsx';

const POLL_INTERVAL_MS = 10 * 1000;

const notifyRead = (): void => {
  window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
};

const ConvoSection = (
  { title, convos, now, onOpen }: Readonly<{
    title: string | undefined;
    convos: readonly IoriBlueskyChatConvoBody[];
    now: number;
    onOpen: (convoId: string) => void;
  }>,
) => (
  <div>
    {title !== undefined && <h2 class={sectionHeadingClass}>{title}</h2>}
    <div class={listCardClass}>
      {convos.map((convo) => (
        <BlueskyChatConvoRow
          key={convo.id}
          convo={convo}
          now={now}
          onOpen={() => onOpen(convo.id)}
        />
      ))}
    </div>
  </div>
);

type ConvoList = Readonly<{ convos: readonly IoriBlueskyChatConvoBody[]; cursor: string | undefined }>;

const listKind = savedKind<ConvoList | null>({
  scope: 'path',
  countOf: (list) => list?.convos.length ?? 0,
  toSaved: (list) => list ?? undefined,
});

/** 続きまで読み込んだ一覧は、最新のページの分だけを新しくする */
const refreshedList = (shown: ConvoList | null, { convos, cursor }: IoriBlueskyChatConvosResponse): ConvoList =>
  shown === null || cursor === null || shown.convos.length <= convos.length
    ? { convos, cursor: cursor ?? undefined }
    : { convos: appendUniqueById(convos, shown.convos), cursor: shown.cursor };

const withoutUnread = (list: ConvoList | null, convoId: string): ConvoList | null =>
  list && {
    ...list,
    convos: list.convos.map((convo) => convo.id === convoId ? { ...convo, unreadCount: 0 } : convo),
  };

const BlueskyConvoSection = () => {
  const [list, setList] = useScreenState<ConvoList | null>('messages:bluesky', () => null, listKind);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const load = async () => {
      try {
        const page = await fetchBlueskyChatConvos();
        setList((prev) => refreshedList(prev, page));
      } catch (cause) {
        console.error('Failed to load Bluesky conversations:', cause);
        if (isConversationUnavailable(cause)) setList(null);
        setError(chatErrorMessageOf(cause));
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
      const page = await fetchBlueskyChatConvos(cursor);
      setList((prev) => ({
        convos: appendUniqueById(prev?.convos ?? [], page.convos),
        cursor: page.cursor === null || page.cursor === cursor ? undefined : page.cursor,
      }));
    } catch (cause) {
      console.error('Failed to load more Bluesky conversations:', cause);
      setError(chatErrorMessageOf(cause));
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  };

  const openConvo = (convoId: string) => setList((prev) => withoutUnread(prev, convoId));

  const now = Date.now();
  const { requests, accepted } = splitConvos(list?.convos ?? []);

  return (
    <section data-testid='bluesky-section' class='space-y-4'>
      {error !== null && <Notice tone='error'>{error}</Notice>}
      {list === null
        ? error === null && <Loading />
        : (
          <>
            {requests.length > 0 && <ConvoSection title='リクエスト' convos={requests} now={now} onOpen={openConvo} />}
            {accepted.length > 0 && (
              <ConvoSection
                title={requests.length > 0 ? '会話' : undefined}
                convos={accepted}
                now={now}
                onOpen={openConvo}
              />
            )}
            {requests.length === 0 && accepted.length === 0 && <EmptyText>まだ会話がありません</EmptyText>}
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

const MESSAGE_SOURCES = ['fediverse', 'bluesky'] as const;

const countOf = (unread: UnreadMessages): number | undefined => typeof unread === 'number' ? unread : undefined;

type UnreadBySource = Readonly<{ fediverse: UnreadMessages; bluesky: UnreadMessages }>;

const linkedKind = savedKind<boolean | undefined>({ scope: 'path' });
const unreadKind = savedKind<UnreadBySource>({ scope: 'path' });

const ConvoListPage = () => {
  const [source, selectSource] = useTabParam(MESSAGE_SOURCES);
  // 連携の有無を確認できないときは、Bluesky のタブを出して中でエラーを見せる
  const [hasBluesky, setHasBluesky] = useScreenState<boolean | undefined>(
    'messages:hasBluesky',
    () => undefined,
    linkedKind,
  );
  const [unread, setUnread] = useScreenState<UnreadBySource>(
    'messages:unread',
    () => ({ fediverse: undefined, bluesky: undefined }),
    unreadKind,
  );

  useEffect(() => {
    fetchBlueskyCredential().then(
      (credential) => setHasBluesky(credential.source !== 'none'),
      () => setHasBluesky(true),
    );
    void fetchUnreadMessagesBySource(fetch).then(setUnread);
  }, []);

  return (
    <>
      <PageHeader title='メッセージ' />
      {hasBluesky === true && (
        <TabList
          idPrefix='messages'
          label='メッセージの種類'
          hasPanels
          tabs={[
            { id: 'fediverse', label: 'Fediverse', count: countOf(unread.fediverse) },
            { id: 'bluesky', label: 'Bluesky', count: countOf(unread.bluesky) },
          ]}
          selected={source}
          onSelect={selectSource}
        />
      )}
      {hasBluesky === undefined && <Loading />}
      <div
        key='fediverse'
        {
          // 後からタブが現れて一覧が下がらないように、連携の有無が分かるまで待つ
          ...(hasBluesky === true
            ? tabPanelProps('messages', 'fediverse', source)
            : { hidden: hasBluesky === undefined })
        }
      >
        <FediverseConversationSection />
      </div>
      {hasBluesky === true && (
        <div key='bluesky' {...tabPanelProps('messages', 'bluesky', source)}>
          <BlueskyConvoSection />
        </div>
      )}
    </>
  );
};

type BlueskyChat = Readonly<{ convo: IoriBlueskyChatConvoBody; log: ChatLog<IoriBlueskyChatMessageBody> }>;

const chatKind = savedKind<BlueskyChat | null>({
  countOf: (chat) => chat?.log.messages.length ?? 0,
  toSaved: (chat) => chat ?? undefined,
});

const messageId = (message: IoriBlueskyChatMessageBody): string | null => message.id;

const mergedMessages = (
  existing: readonly IoriBlueskyChatMessageBody[],
  incoming: readonly IoriBlueskyChatMessageBody[],
): readonly IoriBlueskyChatMessageBody[] => mergeMessages(existing, incoming).messages;

const withMessages = (
  chat: BlueskyChat | null,
  incoming: readonly IoriBlueskyChatMessageBody[],
): BlueskyChat | null =>
  chat && { ...chat, log: { ...chat.log, messages: mergedMessages(chat.log.messages, incoming) } };

const withAccepted = (chat: BlueskyChat | null): BlueskyChat | null =>
  chat && { ...chat, convo: { ...chat.convo, status: 'accepted' } };

const ConvoPage = ({ convoId }: Readonly<{ convoId: string }>) => {
  const [chat, setChat] = useScreenState<BlueskyChat | null>('chat:bluesky', () => null, chatKind);
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const [hadChat] = useState(chat !== null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [text, setText] = useScreenState('chat:text', () => '');
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const isAcceptingRef = useRef(false);
  const isLoadingOlderRef = useRef(false);
  const { isShown } = useScreenNavigation();
  const reportFailure = useSendFailure();
  const showLatest = useLatestMessageScroll(chat?.log.messages);
  const draftName = `chat:bluesky:${convoId}`;
  const sending = useDraftSending(draftName, (message: IoriBlueskyChatMessageBody) => {
    showLatest();
    setChat((prev) => withAccepted(withMessages(prev, [message])));
    setText('');
  });
  const isSending = sending.isSending;
  const isLoaded = chat !== null;

  const markRead = useCallback(async (list: readonly IoriBlueskyChatMessageBody[]) => {
    // 見る前に離れた会話は、未読のまま残す
    if (!isShown()) return;
    try {
      await markBlueskyChatRead(convoId, latestMessageId(list));
      notifyRead();
    } catch (cause) {
      console.error('Failed to mark the Bluesky conversation as read:', cause);
    }
  }, [convoId]);

  useEffect(() => {
    const load = async () => {
      try {
        const [{ convo }, page] = await Promise.all([
          fetchBlueskyChatConvo(convoId),
          fetchBlueskyChatMessages(convoId),
        ]);
        const shown = chatRef.current?.log.messages;
        const hasNew = shown?.at(-1)?.id !== page.messages.at(-1)?.id;
        if (shown === undefined || (hasNew && isNearLatestMessage())) showLatest();
        setChat((prev) => ({ convo, log: ChatLog.refresh(prev?.log, page, messageId, mergedMessages) }));
        if (convo.unreadCount > 0) void markRead(page.messages);
      } catch (cause) {
        console.error('Failed to load the Bluesky conversation:', cause);
        if (isConversationUnavailable(cause)) setChat(null);
        if (!hadChat || isConversationUnavailable(cause)) setLoadError(chatErrorMessageOf(cause));
        else if (isShown()) showToast(CHAT_REFRESH_FAILED_MESSAGE, 'error');
      }
    };
    void load();
  }, [convoId, markRead]);

  useEffect(() => {
    if (!isLoaded) return;
    const poll = async () => {
      if (document.hidden || draftSending.isSending(draftName)) return;
      try {
        const page = await fetchBlueskyChatMessages(convoId);
        const current = chatRef.current;
        if (!isShown() || current == null) return;
        const merged = mergeMessages(current.log.messages, page.messages);
        if (merged.addedCount > 0 && isNearLatestMessage()) showLatest();
        setChat((prev) => withMessages(prev, page.messages));
        if (merged.addedCount > 0) void markRead(merged.messages);
      } catch (cause) {
        console.error('Failed to refresh the Bluesky conversation:', cause);
        if (!isConversationUnavailable(cause)) return;
        setChat(null);
        setLoadError(chatErrorMessageOf(cause));
      }
    };
    const timer = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    const onVisibilityChange = () => void poll();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [convoId, isLoaded, markRead]);

  const loadOlder = async () => {
    const olderCursor = chat?.log.olderCursor;
    if (olderCursor === undefined || isLoadingOlderRef.current) return;
    isLoadingOlderRef.current = true;
    setIsLoadingOlder(true);
    setActionError(null);
    try {
      const page = await fetchBlueskyChatMessages(convoId, olderCursor);
      setChat((prev) => prev && { ...prev, log: ChatLog.withOlder(prev.log, page, olderCursor, prependOlderMessages) });
    } catch (cause) {
      console.error('Failed to load older Bluesky messages:', cause);
      setActionError(chatErrorMessageOf(cause));
    } finally {
      isLoadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  };

  const send = async () => {
    if (!isSendable(text, false) || !sending.start()) return;
    setActionError(null);
    let sent: SentDraft<IoriBlueskyChatMessageBody> | undefined;
    try {
      sent = { value: (await sendBlueskyChatMessage(convoId, text.trim())).message };
    } catch (cause) {
      console.error('Failed to send the Bluesky message:', cause);
      reportFailure(chatErrorMessageOf(cause), setActionError);
    } finally {
      sending.finish(sent);
    }
  };

  const accept = async () => {
    if (isAcceptingRef.current) return;
    isAcceptingRef.current = true;
    setIsAccepting(true);
    setActionError(null);
    try {
      await acceptBlueskyChatConvo(convoId);
      setChat(withAccepted);
      notifyRead();
    } catch (cause) {
      console.error('Failed to accept the Bluesky conversation:', cause);
      setActionError(chatErrorMessageOf(cause));
    } finally {
      isAcceptingRef.current = false;
      setIsAccepting(false);
    }
  };

  const back = { href: '/messages?tab=bluesky', label: 'メッセージ' };

  if (loadError !== null) {
    return (
      <>
        <PageHeader title='メッセージ' back={back} />
        <Notice tone='error'>{loadError}</Notice>
      </>
    );
  }
  if (chat === null) return <Loading />;

  const { convo, log: { messages, olderCursor } } = chat;
  const peer = convo.peers[0];
  const now = Date.now();

  return (
    <div class='chat'>
      <PageHeader
        back={back}
        title={peer === undefined
          ? convoTitle(convo.peers)
          : (
            <a href={blueskyProfilePathOf(peer.did)} class='hover:underline'>
              {convoTitle(convo.peers)}
              <span class='ml-2 text-sm font-normal text-muted'>@{peer.handle}</span>
            </a>
          )}
      />
      {convo.status === 'request' && (
        <div class={`${cardClass} mb-4 flex items-center justify-between gap-3 p-3`}>
          <p class='px-1 text-sm text-ink'>メッセージのリクエストです</p>
          <button type='button' onClick={accept} disabled={isAccepting} class={primaryButtonClass}>承諾する</button>
        </div>
      )}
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
            {messages.map((message, index) => (
              <BlueskyChatMessageItem
                key={message.id ?? `unsupported-${index}`}
                message={message}
                own={isOwnMessage(message, convo.peers)}
                now={now}
              />
            ))}
          </ul>
        )}
      <BlueskyChatComposer
        text={text}
        isSending={isSending}
        canSend={isSendable(text, isSending)}
        error={actionError}
        onChange={setText}
        onSend={() => void send()}
      />
    </div>
  );
};

export const MessagesScreen = ({ pathname }: ScreenProps) => {
  const route = chatRouteOfPath(pathname);
  if (route === undefined) return <EmptyText>この会話は見つかりません。</EmptyText>;
  if (route.kind === 'list') return <ConvoListPage />;
  return route.kind === 'fediverseConvo'
    ? <FediverseConversationPage conversationKey={route.key} />
    : <ConvoPage convoId={route.convoId} />;
};
