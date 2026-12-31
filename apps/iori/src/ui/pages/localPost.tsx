import { useEffect, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { IoriStatusInteractionsResponse } from '../../adaptor/routes/workerIoriActionsRouter.ts';
import {
  deleteStatus,
  failureMessage,
  fetchRemoteContext,
  fetchStatus,
  fetchStatusContext,
  fetchStatusInteractions,
  fetchVerifyCredentials,
} from '../api/mastodonClient.ts';
import { readMeCache } from '../api/pageCache.ts';
import { accountHref, displayStatus, isLocalAccount, withEditOf } from '../api/status.ts';
import { EditPostModal } from '../components/EditPostModal.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostInteractionsView } from '../components/PostInteractionsView.tsx';
import { PostView } from '../components/PostView.tsx';
import { QuoteModal } from '../components/QuoteModal.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import { linkClass, secondaryButtonClass, textButtonClass } from '../components/styles.ts';
import { showToast } from '../components/toast.ts';
import { useEditDialog } from '../hooks/useEditDialog.ts';
import { useFocusedPost } from '../hooks/useFocusedPost.ts';
import { useQuoteDialog } from '../hooks/useQuoteDialog.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { knownContent } from '../router/knownContent.ts';
import { postChangeLog, publishPostChange } from '../router/postChanges.ts';
import type { ScreenProps } from '../router/screen.ts';
import { savedKind } from '../router/screenStore.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import {
  resolveLocalPostThread,
  shouldReloadContext,
  ShownThread,
  showsRemoteContextLoading,
} from './localPostThread.ts';

const threadKind = savedKind<ShownThread | null>({
  countOf: (thread) => thread === null ? 0 : 1 + thread.ancestors.length + thread.descendants.length,
  toSaved: (thread) => thread ?? undefined,
  withPostChange: ShownThread.changePosts,
});

const getIsLoggedIn = (): boolean => {
  const root = document.getElementById('root');
  return root?.dataset.isLoggedIn === 'true';
};

const postIdOfPath = (pathname: string): string | undefined => {
  const pathParts = pathname.split('/');
  const postsIndex = pathParts.indexOf('posts');
  return pathParts[postsIndex + 1];
};

export const LocalPostScreen = ({ pathname }: ScreenProps) => {
  useListShortcuts('posts');
  const postId = postIdOfPath(pathname);
  const [threadData, setThreadData] = useScreenState<ShownThread | null>(
    'post:thread',
    () => {
      const known = postId === undefined ? undefined : knownContent.status(postId);
      return known === undefined ? null : ShownThread.ofPost(known);
    },
    threadKind,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contextFailed, setContextFailed] = useState(false);
  const [isRetryingContext, setIsRetryingContext] = useState(false);
  const [isLoadingRemoteContext, setIsLoadingRemoteContext] = useState(false);
  const [interactions, setInteractions] = useScreenState<IoriStatusInteractionsResponse | null>(
    'post:interactions',
    () => null,
  );
  const [isLoadingInteractions, setIsLoadingInteractions] = useState(false);
  const [isLoggedIn] = useState(() => getIsLoggedIn());
  const [currentAccountId, setCurrentAccountId] = useState<string | undefined>(() => readMeCache()?.id);

  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  const navigation = useScreenNavigation();
  const { containerRef, ancestorsRef, style } = useFocusedPost(threadData?.ancestors.length);

  const fetchThread = async (): Promise<boolean> => {
    if (!postId) {
      setError('投稿が見つかりません');
      setIsLoading(false);
      return false;
    }

    const startedAt = Date.now();
    const [status, context] = await Promise.allSettled([
      fetchStatus(postId),
      fetchStatusContext(postId),
    ]);
    const thread = resolveLocalPostThread(status, context);
    switch (thread.type) {
      case 'notFound':
        setThreadData(null);
        break;
      case 'error':
        setError(thread.message);
        break;
      case 'loaded':
        setThreadData((prev) =>
          ShownThread.mapStatuses(
            ShownThread.loaded(prev, thread),
            (statuses) => postChangeLog.replayOnStatuses(statuses, startedAt),
          )
        );
        setError(null);
        setContextFailed(thread.contextFailed);
        break;
    }
    setIsLoading(false);
    return thread.type === 'loaded';
  };

  const loadRemoteContext = async () => {
    if (!postId) return;

    setIsLoadingRemoteContext(true);
    try {
      const remote = await fetchRemoteContext(postId);
      if (shouldReloadContext(remote)) {
        const context = await fetchStatusContext(postId);
        setThreadData((prev) => ShownThread.withContext(prev, context));
        setContextFailed(false);
      }
      setThreadData(ShownThread.withRemoteContext);
    } catch (err) {
      console.error('Failed to load the remote context:', err);
    } finally {
      setIsLoadingRemoteContext(false);
    }
  };

  const loadInteractions = async () => {
    if (!postId) return;

    setIsLoadingInteractions(true);
    try {
      setInteractions(await fetchStatusInteractions(postId));
    } catch (err) {
      console.error('Failed to load the interactions:', err);
    } finally {
      setIsLoadingInteractions(false);
    }
  };

  const handleRetryContext = async () => {
    if (!postId) return;

    setIsRetryingContext(true);
    try {
      const context = await fetchStatusContext(postId);
      setThreadData((prev) => ShownThread.withContext(prev, context));
      setContextFailed(false);
      setError(null);
    } catch {
      setContextFailed(true);
    } finally {
      setIsRetryingContext(false);
    }
  };

  useEffect(() => {
    const hasRemoteContext = threadData?.hasRemoteContext === true;
    fetchThread().then(async (loaded) => {
      if (!loaded || !isLoggedIn) return;
      await Promise.all([hasRemoteContext ? undefined : loadRemoteContext(), loadInteractions()]);
    });
    if (isLoggedIn && currentAccountId === undefined) {
      fetchVerifyCredentials()
        .then((account) => setCurrentAccountId(account.id))
        .catch((err) => console.error('Failed to load the current account:', err));
    }
  }, []);

  const actions = useStatusListActions();

  const reply = useReplyDialog({ onReplySent: () => void fetchThread() });

  const quote = useQuoteDialog({ onQuoted: () => void fetchThread() });

  const edit = useEditDialog({
    onEdited: (updated) => {
      const update = (status: Status): Status => withEditOf(status, updated);
      publishPostChange({ kind: 'statusUpdated', postId: updated.id, update });
    },
  });

  const handleDelete = async (postId: string) => {
    setDeletingPostId(postId);
    try {
      await deleteStatus(postId);
      publishPostChange({ kind: 'statusRemoved', postId });
      // If the deleted post is the current post, navigate back to user page
      if (threadData?.currentPost.id === postId) {
        navigation.assign(accountHref(displayStatus(threadData.currentPost).account));
      } else {
        // Otherwise, refresh the thread
        fetchThread();
      }
    } catch (err) {
      console.error('Failed to delete:', err);
      showToast(failureMessage('削除', err), 'error');
    } finally {
      setDeletingPostId(null);
    }
  };

  if (threadData === null && isLoading) {
    return <Loading />;
  }

  if (threadData === null && error) return <Notice tone='error' class='py-8 text-center'>{error}</Notice>;

  if (threadData === null) {
    return (
      <div class='py-8 text-center'>
        <p class='text-sm text-muted'>投稿が見つかりません</p>
        <a href='/' class={`${linkClass} inline-flex min-h-11 items-center text-sm`}>ホームに戻る</a>
      </div>
    );
  }

  const focusedPost = displayStatus(threadData.currentPost);
  const originalPostUrl = isLocalAccount(focusedPost.account) ? undefined : focusedPost.url ?? undefined;
  const isWaitingForReplies = isLoading && !threadData.hasContext && focusedPost.replies_count > 0;
  const loadFailed = !isLoading && (contextFailed || (error !== null && !threadData.hasContext));

  return (
    <div ref={containerRef} class='flex flex-col h-full' style={style}>
      <PageHeader
        title='投稿'
        back={{ href: accountHref(focusedPost.account), label: `@${focusedPost.account.acct}` }}
      >
        {!isLoggedIn && <a href='/' class={textButtonClass}>ホーム</a>}
      </PageHeader>

      {/* Thread Content */}
      <div class='flex-1'>
        <div>
          {threadData.ancestors.length > 0 && (
            <div ref={ancestorsRef}>
              {threadData.ancestors.map((post) => (
                <div key={post.id} class='relative'>
                  <PostView
                    status={post}
                    onReply={isLoggedIn ? reply.openReplyDialog : undefined}
                    onQuote={isLoggedIn ? quote.open : undefined}
                    onEdit={isLoggedIn ? edit.open : undefined}
                    onDelete={isLoggedIn ? handleDelete : undefined}
                    isDeleting={deletingPostId === post.id}
                    currentAccountId={currentAccountId}
                    isLoggedIn={isLoggedIn}
                    {...statusActionProps(isLoggedIn ? actions : undefined)}
                  />
                </div>
              ))}
            </div>
          )}
          {threadData.currentPost && (
            <div class='relative'>
              <PostView
                status={threadData.currentPost}
                onReply={isLoggedIn ? reply.openReplyDialog : undefined}
                onQuote={isLoggedIn ? quote.open : undefined}
                onEdit={isLoggedIn ? edit.open : undefined}
                onDelete={isLoggedIn ? handleDelete : undefined}
                isDeleting={deletingPostId === threadData.currentPost.id}
                currentAccountId={currentAccountId}
                isLoggedIn={isLoggedIn}
                {...statusActionProps(isLoggedIn ? actions : undefined)}
              />
              <PostInteractionsView interactions={interactions} />
              {originalPostUrl && (
                <a
                  href={originalPostUrl}
                  target='_blank'
                  rel='noopener noreferrer'
                  class={`${textButtonClass} mb-3 px-4`}
                >
                  元の投稿を開く
                </a>
              )}
            </div>
          )}
          {loadFailed && (
            <div class='flex flex-wrap items-center gap-3 py-3'>
              <Notice tone='error'>返信とスレッドを読み込めませんでした。</Notice>
              <button
                type='button'
                onClick={handleRetryContext}
                disabled={isRetryingContext}
                class={secondaryButtonClass}
              >
                もう一度読み込む
              </button>
            </div>
          )}
          {threadData.descendants.length > 0 && (
            <>
              {threadData.descendants.map((post) => (
                <div key={post.id} class='relative'>
                  <PostView
                    status={post}
                    onReply={isLoggedIn ? reply.openReplyDialog : undefined}
                    onQuote={isLoggedIn ? quote.open : undefined}
                    onEdit={isLoggedIn ? edit.open : undefined}
                    onDelete={isLoggedIn ? handleDelete : undefined}
                    isDeleting={deletingPostId === post.id}
                    currentAccountId={currentAccountId}
                    isLoggedIn={isLoggedIn}
                    {...statusActionProps(isLoggedIn ? actions : undefined)}
                  />
                </div>
              ))}
            </>
          )}
          {isWaitingForReplies && <Loading />}
          {showsRemoteContextLoading(isLoadingRemoteContext || isLoadingInteractions, threadData.currentPost) && (
            <p role='status' class='py-4 text-center text-sm text-muted'>
              相手のサーバーから返信や反応を読み込んでいます
            </p>
          )}
        </div>
      </div>

      {isLoggedIn && <FediverseReplyModal dialog={reply} />}

      {isLoggedIn && quote.target !== null && (
        <QuoteModal
          target={quote.target}
          content={quote.content}
          destination={quote.destination}
          isSending={quote.isSending}
          errorText={quote.errorText}
          onClose={quote.close}
          onSubmit={() => void quote.send()}
          onContentChange={quote.setContent}
          onDestinationChange={quote.setDestination}
          media={quote.media}
        />
      )}

      {isLoggedIn && edit.target !== null && (
        <EditPostModal
          target={edit.target}
          loadState={edit.loadState}
          content={edit.content}
          cw={edit.cw}
          sensitive={edit.sensitive}
          isSending={edit.isSending}
          errorText={edit.errorText}
          onClose={edit.close}
          onSubmit={() => void edit.send()}
          onContentChange={edit.setContent}
          onCwChange={edit.setCw}
          onSensitiveChange={edit.setSensitive}
        />
      )}
    </div>
  );
};
