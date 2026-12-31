import { useEffect, useState } from 'hono/jsx';

import type { Article } from '../../domain/article/article.ts';
import { fetchWithEarly, sendPostAction } from '../api/earlyResponses.ts';
import { ARTICLES_URL, failureMessage, toApiError } from '../api/mastodonClient.ts';
import { keepsCachedView } from '../api/pageCache.ts';
import { readCache, writeCache } from '../api/responseCache.ts';
import { confirmDialog } from '../components/askConfirmation.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostMenu, type PostMenuItem } from '../components/PostMenu.tsx';
import {
  hintClass,
  inputClass,
  labelClass,
  linkClass,
  listCardClass,
  listRowClass,
  listRowHoverClass,
  primaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
import { showToast } from '../components/toast.ts';
import type { SentDraft } from '../router/draftSending.ts';
import { savedKind } from '../router/screenStore.ts';
import { clearShownData } from '../router/shownData.ts';
import { useDraftSending } from '../router/useDraftSending.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { useSendFailure } from '../router/useSendFailure.ts';
import { articleHref } from './articleHref.ts';

type ArticleWithStatus = Article & {
  isPublishing?: boolean;
  isUnpublishing?: boolean;
  isDeleting?: boolean;
  authorUsername?: string;
};

type ArticlesResponse = {
  articles: ArticleWithStatus[];
  authorUsername: string | null;
};

const getIsLoggedIn = (): boolean => {
  const root = document.getElementById('root');
  return root?.dataset.isLoggedIn === 'true';
};

const getAuthorFilter = (): string | null => {
  const author = new URLSearchParams(globalThis.location?.search ?? '').get('author');
  return author === null || author === '' ? null : author;
};

const articlesUrlFor = (author: string | null): string =>
  author === null ? ARTICLES_URL : `${ARTICLES_URL}?author=${encodeURIComponent(author)}`;

const readCachedArticles = (url: string): ArticlesResponse | null => {
  const body = readCache(url)?.body;
  return typeof body === 'object' && body !== null && 'articles' in body && Array.isArray(body.articles)
    ? body as ArticlesResponse
    : null;
};

/** 読み込みに失敗した一覧は空なので残さない */
const savedArticlesKind = savedKind<ArticleWithStatus[]>({
  countOf: (articles) => articles.length,
  toSaved: (articles) =>
    articles.length === 0
      ? undefined
      : articles.map((article) => ({ ...article, isPublishing: false, isUnpublishing: false, isDeleting: false })),
});

export const ArticlesScreen = () => {
  const [authorFilter] = useState(getAuthorFilter);
  const [articlesUrl] = useState(() => articlesUrlFor(authorFilter));
  const [cached] = useState(() => readCachedArticles(articlesUrl));
  const [articles, setArticles, isRestored] = useScreenState(
    'articles:list',
    () => cached?.articles ?? [],
    savedArticlesKind,
  );
  const [authorUsername, setAuthorUsername] = useScreenState(
    'articles:authorUsername',
    () => cached?.authorUsername ?? null,
  );
  const hasShown = isRestored || cached !== null;
  const [isLoading, setIsLoading] = useState(!hasShown);
  const [error, setError] = useState<string | null>(null);
  const [isLoggedIn] = useState(() => getIsLoggedIn());
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newArticlePostId, setNewArticlePostId] = useScreenState('articles:newPostId', () => '');
  const [newArticleTitle, setNewArticleTitle] = useScreenState('articles:newTitle', () => '');
  const [createError, setCreateError] = useState<string | null>(null);
  const reportFailure = useSendFailure();
  const creation = useDraftSending('articles:new', (created: ArticleWithStatus) => {
    setArticles((prev) => [
      { ...created, authorUsername: authorUsername ?? undefined },
      ...prev.filter(({ articleId }) => articleId !== created.articleId),
    ]);
    setShowCreateModal(false);
    setNewArticlePostId('');
    setNewArticleTitle('');
  });
  const isCreating = creation.isSending;

  const fetchArticles = async () => {
    try {
      const res = await fetchWithEarly(articlesUrl);
      const isUnauthorized = res.status === 401;
      if (isUnauthorized) clearShownData();
      const data = (await res.json()) as ArticlesResponse | { error: string };

      if ('error' in data) {
        if (!keepsCachedView(hasShown, isUnauthorized)) setError(data.error);
      } else {
        if (res.ok && isLoggedIn) writeCache(articlesUrl, data);
        setArticles(data.articles);
        setAuthorUsername(data.authorUsername ?? null);
      }
    } catch (err) {
      if (!hasShown) setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchArticles();
  }, []);

  const handlePublish = async (articleId: string) => {
    setArticles((prev) => prev.map((a) => (a.articleId === articleId ? { ...a, isPublishing: true } : a)));

    try {
      const res = await sendPostAction(`/api/iori/v1/articles/${articleId}/publish`, {
        method: 'POST',
      });
      if (!res.ok) throw await toApiError(res);
      const data = await res.json();
      setArticles((prev) =>
        prev.map((a) =>
          a.articleId === articleId
            ? { ...data.article, authorUsername: a.authorUsername, isPublishing: false }
            : a
        )
      );
    } catch (err) {
      console.error('Failed to publish the article:', err);
      showToast(failureMessage('公開', err), 'error');
    } finally {
      setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isPublishing: false } : a));
    }
  };

  const handleUnpublish = async (articleId: string) => {
    setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isUnpublishing: true } : a));

    try {
      const res = await sendPostAction(`/api/iori/v1/articles/${articleId}/unpublish`, {
        method: 'POST',
      });
      if (!res.ok) throw await toApiError(res);
      const data = await res.json();
      setArticles((prev) =>
        prev.map((a) =>
          a.articleId === articleId
            ? { ...data.article, authorUsername: a.authorUsername, isUnpublishing: false }
            : a
        )
      );
    } catch (err) {
      console.error('Failed to unpublish the article:', err);
      showToast(failureMessage('非公開への変更', err), 'error');
    } finally {
      setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isUnpublishing: false } : a));
    }
  };

  const handleDelete = async (articleId: string) => {
    if (!await confirmDialog({ title: '記事を削除しますか？', confirmLabel: '削除', tone: 'danger' })) return;

    setArticles((prev) => prev.map((a) => (a.articleId === articleId ? { ...a, isDeleting: true } : a)));

    try {
      const res = await sendPostAction(`/api/iori/v1/articles/${articleId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw await toApiError(res);
      setArticles((prev) => prev.filter((a) => a.articleId !== articleId));
    } catch (err) {
      console.error('Failed to delete the article:', err);
      showToast(failureMessage('削除', err), 'error');
    } finally {
      setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isDeleting: false } : a));
    }
  };

  const handleCreateArticle = async () => {
    if (!newArticlePostId.trim() || !newArticleTitle.trim()) {
      setCreateError('投稿IDとタイトルを入力してください');
      return;
    }

    if (!creation.start()) return;
    setCreateError(null);

    let created: SentDraft<ArticleWithStatus> | undefined;
    try {
      const res = await sendPostAction('/api/iori/v1/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rootPostId: newArticlePostId.trim(),
          title: newArticleTitle.trim(),
        }),
      });
      if (!res.ok) throw await toApiError(res);
      created = { value: (await res.json()).article };
    } catch (err) {
      console.error('Failed to create the article:', err);
      reportFailure(failureMessage('作成', err), setCreateError);
    } finally {
      creation.finish(created);
    }
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const statusLabel = (article: ArticleWithStatus): string => {
    if (article.isPublishing) return '公開中...';
    if (article.isUnpublishing) return '処理中...';
    if (article.isDeleting) return '削除中...';
    switch (article.status) {
      case 'draft':
        return '下書き';
      case 'published':
        return '公開';
      case 'unpublished':
        return '非公開';
    }
  };

  const menuItemsOf = (article: ArticleWithStatus): readonly PostMenuItem[] => [
    article.status === 'published'
      ? {
        key: 'unpublish',
        label: '非公開にする',
        kind: 'action',
        onSelect: () => article.isUnpublishing ? undefined : handleUnpublish(article.articleId),
      }
      : {
        key: 'publish',
        label: '公開',
        kind: 'action',
        onSelect: () => article.isPublishing ? undefined : handlePublish(article.articleId),
      },
    {
      key: 'delete',
      label: '削除',
      kind: 'action',
      danger: true,
      onSelect: () => article.isDeleting ? undefined : handleDelete(article.articleId),
    },
  ];

  const isPublicView = !isLoggedIn || authorFilter !== null;

  if (isLoading) {
    return <Loading />;
  }

  if (error) return <Notice tone='error' class='py-8 text-center'>{error}</Notice>;

  const displayArticles = isPublicView ? articles.filter((a) => a.status === 'published') : articles;

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setCreateError(null);
  };

  return (
    <div>
      <PageHeader title={authorFilter === null ? '記事' : `@${authorFilter} の記事`}>
        {authorFilter !== null && (
          <a href='/articles' class={`${linkClass} inline-flex min-h-11 flex-shrink-0 items-center text-sm`}>
            すべての記事
          </a>
        )}
        {!isPublicView && (
          <button type='button' onClick={() => setShowCreateModal(true)} class={primaryButtonClass}>
            新規作成
          </button>
        )}
      </PageHeader>

      {displayArticles.length === 0
        ? <EmptyText>{isPublicView ? '公開中の記事がありません' : 'まだ記事がありません'}</EmptyText>
        : (
          <div class={listCardClass}>
            {displayArticles.map((article) => (
              <div key={article.articleId} class={`${listRowClass} ${listRowHoverClass} relative`}>
                <div class='min-w-0 flex-1'>
                  <h2 class='break-words text-lg font-bold text-ink'>
                    <a
                      href={articleHref(article, authorUsername)}
                      class="after:absolute after:inset-0 after:content-['']"
                    >
                      {article.title}
                    </a>
                  </h2>
                  <p class='flex flex-wrap items-center gap-x-3 text-sm text-muted'>
                    {!isPublicView && <span>{statusLabel(article)}</span>}
                    <span>{formatDate(article.publishedAt ?? article.createdAt)}</span>
                    {isPublicView && article.authorUsername && (
                      <a
                        href={`/articles?author=${encodeURIComponent(article.authorUsername)}`}
                        class={`${linkClass} relative z-10 inline-flex min-h-10 items-center`}
                      >
                        @{article.authorUsername}
                      </a>
                    )}
                  </p>
                </div>
                {!isPublicView && (
                  <div class='relative z-10 flex-shrink-0'>
                    <PostMenu items={menuItemsOf(article)} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      {!isPublicView && showCreateModal && (
        <Dialog
          labelledBy='article-dialog-title'
          canClose={!isCreating}
          onClose={closeCreateModal}
          class='w-[calc(100%-32px)] max-w-[440px] overflow-y-auto rounded-dialog p-5'
        >
          <h2 id='article-dialog-title' class='mb-4 text-lg font-bold text-ink'>新しい記事を作成</h2>

          {createError && <Notice tone='error' class='mb-3'>{createError}</Notice>}

          <div class='space-y-4'>
            <div>
              <label for='article-post-id' class={labelClass}>投稿ID</label>
              <input
                id='article-post-id'
                type='text'
                value={newArticlePostId}
                readOnly={isCreating}
                onInput={(e) => setNewArticlePostId((e.target as HTMLInputElement).value)}
                aria-describedby='article-post-id-hint'
                class={inputClass}
              />
              <p id='article-post-id-hint' class={`${hintClass} mt-1`}>
                スレッドの最初の投稿の URL 末尾（UUID）を入力します
              </p>
            </div>

            <div>
              <label for='article-title' class={labelClass}>タイトル</label>
              <input
                id='article-title'
                type='text'
                value={newArticleTitle}
                readOnly={isCreating}
                onInput={(e) => setNewArticleTitle((e.target as HTMLInputElement).value)}
                maxLength={200}
                class={inputClass}
              />
            </div>
          </div>

          <div class='mt-5 flex justify-end gap-3'>
            <button type='button' onClick={closeCreateModal} class={textButtonClass} disabled={isCreating}>
              キャンセル
            </button>
            <button
              type='button'
              onClick={handleCreateArticle}
              class={primaryButtonClass}
              disabled={isCreating || !newArticlePostId.trim() || !newArticleTitle.trim()}
            >
              {isCreating ? '作成中...' : '作成'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};
