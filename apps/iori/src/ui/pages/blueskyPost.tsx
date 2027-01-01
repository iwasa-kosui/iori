import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyPostUrl } from '../../helper/blueskyUrl.ts';
import { type BlueskyPostThread, fetchBlueskyPostThread, isMastodonApiError } from '../api/mastodonClient.ts';
import { blueskyItemActionProps, type BlueskyPostActions } from '../components/blueskyPostActions.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from '../components/BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from '../components/BlueskyReportPostModal.tsx';
import { BlueskyTimelineItemView } from '../components/BlueskyTimelineItemView.tsx';
import { Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { cardClass, textButtonClass } from '../components/styles.ts';
import { useBlueskyQuoteDialog } from '../hooks/useBlueskyQuoteDialog.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { useFocusedPost } from '../hooks/useFocusedPost.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { knownContent } from '../router/knownContent.ts';
import { postChangeLog } from '../router/postChanges.ts';
import type { ScreenProps } from '../router/screen.ts';
import { savedKind } from '../router/screenStore.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { ShownBlueskyThread, threadItems } from './blueskyThread.ts';

type ThreadNode = BlueskyPostThread['ancestors'][number];

const REPLY_INDENT_CLASSES = ['', 'ml-4', 'ml-8', 'ml-12'] as const;
const POST_PATH_PATTERN = /^\/bluesky\/profile\/([^/]+)\/post\/([^/]+)\/?$/;

const postUriOfPath = (pathname: string): string | undefined => {
  const match = POST_PATH_PATTERN.exec(pathname);
  if (match === null) return undefined;
  try {
    return `at://${decodeURIComponent(match[1]!)}/app.bsky.feed.post/${decodeURIComponent(match[2]!)}`;
  } catch {
    return undefined;
  }
};

const errorMessageOf = (error: unknown): string => {
  if (!isMastodonApiError(error)) return '読み込めませんでした。時間をおいて再度お試しください。';
  if (error.status === 403) return 'この投稿は所有者だけが見られます。';
  if (error.status === 404) return '投稿が見つからないか、表示できません。';
  if (error.status === 429) return 'Bluesky の利用上限に達しました。時間をおいて再度お試しください';
  return `読み込めませんでした: ${error.message}`;
};

const Placeholder = ({ text }: Readonly<{ text: string }>) => (
  <div class={`${cardClass} mb-3 p-4 text-sm text-muted`}>
    {text}
  </div>
);

export const ThreadNodeView = ({ node, isFocused, actions }: Readonly<{
  node: ThreadNode;
  isFocused?: boolean;
  actions: BlueskyPostActions;
}>) => {
  if (node.kind === 'notFound') return <Placeholder text='削除されたか見つからない投稿' />;
  if (node.kind === 'blocked') return <Placeholder text='表示できない投稿（ブロック）' />;
  return (
    <BlueskyTimelineItemView
      item={node.item}
      isSelected={isFocused === true}
      {...blueskyItemActionProps(actions)}
    />
  );
};

const threadKind = savedKind<ShownBlueskyThread | null>({
  countOf: (thread) => thread === null ? 0 : threadItems(thread).length,
  toSaved: (thread) => thread ?? undefined,
  withPostChange: (thread, change) => thread === null ? null : ShownBlueskyThread.changePosts(thread, change),
});

const fetchThread = async (uri: string): Promise<ShownBlueskyThread> => {
  const startedAt = Date.now();
  const thread = ShownBlueskyThread.loaded(await fetchBlueskyPostThread(uri));
  return postChangeLog.replay(thread, startedAt, ShownBlueskyThread.changePosts);
};

const moderationOptions = {
  removeItems: () => false,
  keptItemsNote: 'この画面の投稿は再読み込みまで表示されます',
};

export const BlueskyPostScreen = ({ pathname }: ScreenProps) => {
  useListShortcuts('posts');
  const uri = postUriOfPath(pathname);
  const navigation = useScreenNavigation();
  const [thread, setThread] = useScreenState<ShownBlueskyThread | null>(
    'post:blueskyThread',
    () => {
      const known = uri === undefined ? undefined : knownContent.blueskyItem(uri);
      return known === undefined ? null : ShownBlueskyThread.ofPost(known);
    },
    threadKind,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  const hasScrolledRef = useRef(thread !== null);
  const { containerRef, ancestorsRef, style } = useFocusedPost(thread?.ancestors.length);

  const reloadThread = useCallback(() => {
    if (uri === undefined) return;
    fetchThread(uri)
      .then(setThread)
      .catch((err) => console.error('Failed to reload the Bluesky thread:', err));
  }, [uri]);
  const onPostDeleted = useCallback((item: IoriBlueskyTimelineItemBody) => {
    if (item.uri !== uri) {
      reloadThread();
      return;
    }
    navigation.assign('/');
  }, [uri, reloadThread]);
  const { actions: uriActions, replyDialog, reportDialog, notice } = useBlueskyUriActions(undefined, {
    ...moderationOptions,
    onPostDeleted,
  });
  const quoteDialog = useBlueskyQuoteDialog();
  const actions: BlueskyPostActions = { ...uriActions, onQuote: quoteDialog.open };

  useEffect(() => {
    if (uri === undefined) {
      setError('投稿が見つからないか、表示できません。');
      setIsLoading(false);
      return;
    }
    fetchThread(uri)
      .then(setThread)
      .catch((err) => {
        if (isMastodonApiError(err) && (err.status === 403 || err.status === 404)) setThread(null);
        setError(errorMessageOf(err));
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (thread === null || hasScrolledRef.current) return;
    hasScrolledRef.current = true;
    if (thread.ancestors.length > 0) focusRef.current?.scrollIntoView({ block: 'start' });
  }, [thread]);

  const { send: sendReplyOnly } = replyDialog;
  const sendReply = useCallback(async (): Promise<boolean> => {
    const sent = await sendReplyOnly();
    if (sent) reloadThread();
    return sent;
  }, [sendReplyOnly, reloadThread]);

  if (isLoading && thread === null) {
    return <Loading />;
  }

  const openOnBluesky = thread === null ? undefined : blueskyPostUrl(thread.post.authorDid, thread.post.uri);

  return (
    <div ref={containerRef} class='flex flex-col h-full' style={style}>
      <PageHeader title='投稿' back={{ href: '/', label: 'ホーム' }} />

      {error !== null && thread?.hasContext !== true && <Notice tone='error' class='py-8 text-center'>{error}</Notice>}

      {thread !== null && (
        <div>
          <div>
            <div ref={ancestorsRef}>
              {thread.ancestors.map((node) => (
                <ThreadNodeView key={node.kind === 'post' ? node.item.uri : node.uri} node={node} actions={actions} />
              ))}
            </div>
            <div ref={focusRef}>
              <ThreadNodeView node={{ kind: 'post', item: thread.post }} isFocused actions={actions} />
              {openOnBluesky !== undefined && (
                <div class='mb-3 px-4'>
                  <a
                    href={openOnBluesky}
                    target='_blank'
                    rel='noopener noreferrer'
                    class={textButtonClass}
                  >
                    Bluesky で開く
                  </a>
                </div>
              )}
            </div>
            {thread.replies.map(({ depth, node }) => (
              <div
                key={node.kind === 'post' ? node.item.uri : node.uri}
                class={REPLY_INDENT_CLASSES[Math.min(depth, REPLY_INDENT_CLASSES.length - 1)]}
              >
                <ThreadNodeView node={node} actions={actions} />
              </div>
            ))}
          </div>
        </div>
      )}

      <BlueskyReplyModal dialog={{ ...replyDialog, send: sendReply }} />
      <BlueskyReportPostModal reportDialog={reportDialog} {...(notice === undefined ? {} : { notice })} />
      <BlueskyQuoteModal dialog={quoteDialog} />
    </div>
  );
};
