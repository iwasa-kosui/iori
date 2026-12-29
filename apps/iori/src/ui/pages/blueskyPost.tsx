import { useCallback, useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { blueskyPostUrl } from '../../helper/blueskyUrl.ts';
import { type BlueskyPostThread, fetchBlueskyPostThread, isMastodonApiError } from '../api/mastodonClient.ts';
import { blueskyItemActionProps, type BlueskyPostActions } from '../components/blueskyPostActions.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from '../components/BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from '../components/BlueskyReportPostModal.tsx';
import { BlueskyTimelineItemView } from '../components/BlueskyTimelineItemView.tsx';
import { Loading, Notice } from '../components/Notice.tsx';
import { textButtonClass } from '../components/styles.ts';
import type { BlueskyItemsUpdater } from '../hooks/optimisticBlueskyLike.ts';
import { useBlueskyQuoteDialog } from '../hooks/useBlueskyQuoteDialog.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { updateThreadItems } from './blueskyThread.ts';

type ThreadNode = BlueskyPostThread['ancestors'][number];

const REPLY_INDENT_CLASSES = ['', 'ml-4', 'ml-8', 'ml-12'] as const;
const POST_PATH_PATTERN = /^\/bluesky\/profile\/([^/]+)\/post\/([^/]+)\/?$/;

const postUriFromLocation = (): string | undefined => {
  const match = POST_PATH_PATTERN.exec(window.location.pathname);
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
  <div class='border-b border-line py-4 text-sm text-muted'>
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
      {...blueskyItemActionProps(actions, node.item)}
    />
  );
};

const moderationOptions = {
  removeItems: () => false,
  keptItemsNote: 'この画面の投稿は再読み込みまで表示されます',
};

const BlueskyPostPage = () => {
  const [thread, setThread] = useState<BlueskyPostThread | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  const hasScrolledRef = useRef(false);

  const updateItems: BlueskyItemsUpdater = useCallback((updater) => {
    setThread((prev) => prev === null ? prev : updateThreadItems(prev, updater));
  }, []);
  const reloadThread = useCallback(() => {
    const uri = postUriFromLocation();
    if (uri === undefined) return;
    fetchBlueskyPostThread(uri)
      .then(setThread)
      .catch((err) => console.error('Failed to reload the Bluesky thread:', err));
  }, []);
  const onPostDeleted = useCallback((item: IoriBlueskyTimelineItemBody) => {
    if (item.uri !== postUriFromLocation()) {
      reloadThread();
      return;
    }
    window.location.href = '/';
  }, [reloadThread]);
  const { actions: uriActions, replyDialog, reportDialog, notice } = useBlueskyUriActions(updateItems, {
    ...moderationOptions,
    onPostDeleted,
  });
  const quoteDialog = useBlueskyQuoteDialog();
  const actions: BlueskyPostActions = { ...uriActions, onQuote: quoteDialog.open };

  useEffect(() => {
    const uri = postUriFromLocation();
    if (uri === undefined) {
      setError('投稿が見つからないか、表示できません。');
      setIsLoading(false);
      return;
    }
    fetchBlueskyPostThread(uri)
      .then(setThread)
      .catch((err) => setError(errorMessageOf(err)))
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

  if (isLoading) {
    return <Loading />;
  }

  const openOnBluesky = thread === null ? undefined : blueskyPostUrl(thread.post.authorDid, thread.post.uri);

  return (
    <div class='flex flex-col h-full'>
      <div class='flex flex-shrink-0 items-center border-b border-line'>
        <a href='/' class='flex min-h-11 items-center gap-2 font-bold text-ink'>
          <svg class='h-5 w-5' aria-hidden='true' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
            <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M15 19l-7-7 7-7' />
          </svg>
          ホーム
        </a>
      </div>

      {error !== null && <Notice tone='error' class='py-8 text-center'>{error}</Notice>}

      {thread !== null && (
        <div class='flex-1 min-h-0 overflow-y-auto'>
          <div>
            {thread.ancestors.map((node) => (
              <ThreadNodeView key={node.kind === 'post' ? node.item.uri : node.uri} node={node} actions={actions} />
            ))}
            <div ref={focusRef}>
              <ThreadNodeView node={{ kind: 'post', item: thread.post }} isFocused actions={actions} />
              {openOnBluesky !== undefined && (
                <div class='pl-[3.25rem]'>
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

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<BlueskyPostPage />, root);
}
