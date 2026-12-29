import { useCallback, useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type {
  IoriBlueskyChatConvoBody,
  IoriBlueskyChatMessageBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyProfilePathOf } from '../../helper/blueskyUrl.ts';
import {
  acceptBlueskyChatConvo,
  fetchBlueskyChatConvo,
  fetchBlueskyChatConvos,
  fetchBlueskyChatMessages,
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
import { appendUniqueById } from '../hooks/appendUnique.ts';
import {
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
import { FediverseConversationPage, FediverseConversationSection } from './fediverseMessages.tsx';

const POLL_INTERVAL_MS = 10 * 1000;
const NEAR_BOTTOM_PX = 200;

const isNearBottom = (): boolean =>
  document.documentElement.scrollHeight - window.scrollY - window.innerHeight < NEAR_BOTTOM_PX;

const notifyRead = (): void => {
  window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
};

const ConvoSection = (
  { title, convos, now }: Readonly<{
    title: string | undefined;
    convos: readonly IoriBlueskyChatConvoBody[];
    now: number;
  }>,
) => (
  <div>
    {title !== undefined && <h2 class={sectionHeadingClass}>{title}</h2>}
    <div class={listCardClass}>
      {convos.map((convo) => <BlueskyChatConvoRow key={convo.id} convo={convo} now={now} />)}
    </div>
  </div>
);

const BlueskyConvoSection = () => {
  const [convos, setConvos] = useState<readonly IoriBlueskyChatConvoBody[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const load = async () => {
      try {
        const page = await fetchBlueskyChatConvos();
        setConvos(page.convos);
        setCursor(page.cursor ?? undefined);
      } catch (cause) {
        console.error('Failed to load Bluesky conversations:', cause);
        setError(chatErrorMessageOf(cause));
      }
    };
    void load();
  }, []);

  const loadMore = async () => {
    if (cursor === undefined || isLoadingMoreRef.current) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const page = await fetchBlueskyChatConvos(cursor);
      setConvos((prev) => appendUniqueById(prev ?? [], page.convos));
      setCursor(page.cursor === null || page.cursor === cursor ? undefined : page.cursor);
    } catch (cause) {
      console.error('Failed to load more Bluesky conversations:', cause);
      setError(chatErrorMessageOf(cause));
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  };

  const now = Date.now();
  const { requests, accepted } = splitConvos(convos ?? []);

  return (
    <section data-testid='bluesky-section' class='space-y-4'>
      {error !== null && <Notice tone='error'>{error}</Notice>}
      {convos === null
        ? error === null && <Loading />
        : (
          <>
            {requests.length > 0 && <ConvoSection title='リクエスト' convos={requests} now={now} />}
            {accepted.length > 0 && (
              <ConvoSection title={requests.length > 0 ? '会話' : undefined} convos={accepted} now={now} />
            )}
            {requests.length === 0 && accepted.length === 0 && <EmptyText>まだ会話がありません</EmptyText>}
            {cursor !== undefined && (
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

const ConvoListPage = () => {
  const [source, selectSource] = useTabParam(MESSAGE_SOURCES);
  // 連携の有無を確認できないときは、Bluesky のタブを出して中でエラーを見せる
  const [hasBluesky, setHasBluesky] = useState<boolean | undefined>(undefined);
  const [unread, setUnread] = useState<Readonly<{ fediverse: UnreadMessages; bluesky: UnreadMessages }>>({
    fediverse: undefined,
    bluesky: undefined,
  });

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
      <div
        key='fediverse'
        {...(hasBluesky === true ? tabPanelProps('messages', 'fediverse', source) : {})}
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

const ConvoPage = ({ convoId }: Readonly<{ convoId: string }>) => {
  const [convo, setConvo] = useState<IoriBlueskyChatConvoBody | null>(null);
  const [messages, setMessages] = useState<readonly IoriBlueskyChatMessageBody[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | undefined>(undefined);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const messagesRef = useRef<readonly IoriBlueskyChatMessageBody[]>([]);
  const isSendingRef = useRef(false);
  const isAcceptingRef = useRef(false);
  const isLoadingOlderRef = useRef(false);
  const scrollToBottomRef = useRef(false);

  const replaceMessages = (next: readonly IoriBlueskyChatMessageBody[]) => {
    messagesRef.current = next;
    setMessages(next);
  };

  const markRead = useCallback(async (list: readonly IoriBlueskyChatMessageBody[]) => {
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
        const [loadedConvo, page] = await Promise.all([
          fetchBlueskyChatConvo(convoId),
          fetchBlueskyChatMessages(convoId),
        ]);
        setConvo(loadedConvo.convo);
        replaceMessages(page.messages);
        setOlderCursor(page.cursor ?? undefined);
        scrollToBottomRef.current = true;
        setIsLoaded(true);
        if (loadedConvo.convo.unreadCount > 0) void markRead(page.messages);
      } catch (cause) {
        console.error('Failed to load the Bluesky conversation:', cause);
        setLoadError(chatErrorMessageOf(cause));
      }
    };
    void load();
  }, [convoId, markRead]);

  useEffect(() => {
    if (!isLoaded) return;
    const poll = async () => {
      if (document.hidden || isSendingRef.current) return;
      try {
        const page = await fetchBlueskyChatMessages(convoId);
        const merged = mergeMessages(messagesRef.current ?? [], page.messages);
        scrollToBottomRef.current = merged.addedCount > 0 && isNearBottom();
        replaceMessages(merged.messages);
        if (merged.addedCount > 0) void markRead(merged.messages);
      } catch (cause) {
        console.error('Failed to refresh the Bluesky conversation:', cause);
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

  useEffect(() => {
    if (!scrollToBottomRef.current) return;
    scrollToBottomRef.current = false;
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [messages]);

  const loadOlder = async () => {
    if (olderCursor === undefined || isLoadingOlderRef.current) return;
    isLoadingOlderRef.current = true;
    setIsLoadingOlder(true);
    setActionError(null);
    try {
      const page = await fetchBlueskyChatMessages(convoId, olderCursor);
      replaceMessages(prependOlderMessages(messagesRef.current ?? [], page.messages));
      setOlderCursor(page.cursor === null || page.cursor === olderCursor ? undefined : page.cursor);
    } catch (cause) {
      console.error('Failed to load older Bluesky messages:', cause);
      setActionError(chatErrorMessageOf(cause));
    } finally {
      isLoadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  };

  const send = async () => {
    if (isSendingRef.current || !isSendable(text, false)) return;
    isSendingRef.current = true;
    setIsSending(true);
    setActionError(null);
    try {
      const sent = await sendBlueskyChatMessage(convoId, text.trim());
      scrollToBottomRef.current = true;
      replaceMessages(mergeMessages(messagesRef.current ?? [], [sent.message]).messages);
      setText('');
      setConvo((prev) => prev === null ? prev : { ...prev, status: 'accepted' });
    } catch (cause) {
      console.error('Failed to send the Bluesky message:', cause);
      setActionError(chatErrorMessageOf(cause));
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  const accept = async () => {
    if (isAcceptingRef.current) return;
    isAcceptingRef.current = true;
    setIsAccepting(true);
    setActionError(null);
    try {
      await acceptBlueskyChatConvo(convoId);
      setConvo((prev) => prev === null ? prev : { ...prev, status: 'accepted' });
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
  if (convo === null || !isLoaded) return <Loading />;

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

const App = () => {
  const route = chatRouteOfPath(window.location.pathname);
  if (route === undefined) return <EmptyText>この会話は見つかりません。</EmptyText>;
  if (route.kind === 'list') return <ConvoListPage />;
  return route.kind === 'fediverseConvo'
    ? <FediverseConversationPage conversationKey={route.key} />
    : <ConvoPage convoId={route.convoId} />;
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<App />, root);
}
