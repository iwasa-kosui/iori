import { useEffect, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { Article } from '../../domain/article/article.ts';
import { ARTICLES_URL } from '../api/mastodonClient.ts';
import { keepsCachedView } from '../api/pageCache.ts';
import { clearAllCache, readCache, writeCache } from '../api/responseCache.ts';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import {
  dangerTextButtonClass,
  dialogClass,
  dialogOverlayClass,
  hintClass,
  inputClass,
  labelClass,
  linkClass,
  primaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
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

const ArticlesPage = () => {
  const [authorFilter] = useState(getAuthorFilter);
  const [articlesUrl] = useState(() => articlesUrlFor(authorFilter));
  const [cached] = useState(() => readCachedArticles(articlesUrl));
  const [articles, setArticles] = useState<ArticleWithStatus[]>(cached?.articles ?? []);
  const [authorUsername, setAuthorUsername] = useState<string | null>(cached?.authorUsername ?? null);
  const [isLoading, setIsLoading] = useState(cached === null);
  const [error, setError] = useState<string | null>(null);
  const [isLoggedIn] = useState(() => getIsLoggedIn());
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newArticlePostId, setNewArticlePostId] = useState('');
  const [newArticleTitle, setNewArticleTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchArticles = async () => {
    try {
      const res = await fetch(articlesUrl);
      const isUnauthorized = res.status === 401;
      if (isUnauthorized) clearAllCache();
      const data = (await res.json()) as ArticlesResponse | { error: string };

      if ('error' in data) {
        if (!keepsCachedView(cached !== null, isUnauthorized)) setError(data.error);
      } else {
        if (res.ok && isLoggedIn) writeCache(articlesUrl, data);
        setArticles(data.articles);
        setAuthorUsername(data.authorUsername ?? null);
      }
    } catch (err) {
      if (cached === null) setError((err as Error).message);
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
      const res = await fetch(`/api/iori/v1/articles/${articleId}/publish`, {
        method: 'POST',
      });
      const data = await res.json();

      if ('error' in data) {
        alert(data.error);
      } else {
        setArticles((prev) =>
          prev.map((a) =>
            a.articleId === articleId
              ? { ...data.article, authorUsername: a.authorUsername, isPublishing: false }
              : a
          )
        );
      }
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isPublishing: false } : a));
    }
  };

  const handleUnpublish = async (articleId: string) => {
    setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isUnpublishing: true } : a));

    try {
      const res = await fetch(`/api/iori/v1/articles/${articleId}/unpublish`, {
        method: 'POST',
      });
      const data = await res.json();

      if ('error' in data) {
        alert(data.error);
      } else {
        setArticles((prev) =>
          prev.map((a) =>
            a.articleId === articleId
              ? { ...data.article, authorUsername: a.authorUsername, isUnpublishing: false }
              : a
          )
        );
      }
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isUnpublishing: false } : a));
    }
  };

  const handleDelete = async (articleId: string) => {
    if (!confirm('この記事を削除しますか？')) {
      return;
    }

    setArticles((prev) => prev.map((a) => (a.articleId === articleId ? { ...a, isDeleting: true } : a)));

    try {
      const res = await fetch(`/api/iori/v1/articles/${articleId}`, {
        method: 'DELETE',
      });
      const data = await res.json();

      if ('error' in data) {
        alert(data.error);
      } else {
        setArticles((prev) => prev.filter((a) => a.articleId !== articleId));
      }
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setArticles((prev) => prev.map((a) => a.articleId === articleId ? { ...a, isDeleting: false } : a));
    }
  };

  const handleCreateArticle = async () => {
    if (!newArticlePostId.trim() || !newArticleTitle.trim()) {
      setCreateError('投稿IDとタイトルを入力してください');
      return;
    }

    setIsCreating(true);
    setCreateError(null);

    try {
      const res = await fetch('/api/iori/v1/articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rootPostId: newArticlePostId.trim(),
          title: newArticleTitle.trim(),
        }),
      });
      const data = await res.json();

      if ('error' in data) {
        setCreateError(data.error);
      } else {
        setArticles((
          prev,
        ) => [{ ...(data.article as ArticleWithStatus), authorUsername: authorUsername ?? undefined }, ...prev]);
        setShowCreateModal(false);
        setNewArticlePostId('');
        setNewArticleTitle('');
      }
    } catch (err) {
      setCreateError((err as Error).message);
    } finally {
      setIsCreating(false);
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

  const getStatusBadge = (status: Article['status']) => {
    switch (status) {
      case 'draft':
        return <span class='text-xs text-muted'>下書き</span>;
      case 'published':
        return <span class='text-xs text-muted'>公開中</span>;
      case 'unpublished':
        return <span class='text-xs text-muted'>非公開</span>;
    }
  };

  const isPublicView = !isLoggedIn || authorFilter !== null;

  if (isLoading) {
    return <Loading />;
  }

  if (error) return <Notice tone='error' class='py-8 text-center'>{error}</Notice>;

  return (
    <div class='flex flex-col h-full'>
      <div class='flex flex-shrink-0 items-center justify-between gap-3 border-b border-line pb-2'>
        <h1 class='text-xl font-bold text-ink'>記事</h1>
        {!isPublicView && (
          <button type='button' onClick={() => setShowCreateModal(true)} class={primaryButtonClass}>
            新規作成
          </button>
        )}
      </div>

      {authorFilter !== null && (
        <div class='flex flex-shrink-0 items-center justify-between gap-4 border-b border-line'>
          <h2 class='truncate py-2 font-medium text-ink'>@{authorFilter} の記事</h2>
          <a href='/articles' class={`${linkClass} inline-flex min-h-11 flex-shrink-0 items-center text-sm`}>
            すべての記事
          </a>
        </div>
      )}

      {/* Articles List */}
      {(() => {
        const displayArticles = isPublicView ? articles.filter((a) => a.status === 'published') : articles;

        if (displayArticles.length === 0) {
          return <EmptyText>{isPublicView ? '公開中の記事がありません' : 'まだ記事がありません'}</EmptyText>;
        }

        // Public view: card view without admin buttons
        if (isPublicView) {
          return (
            <div>
              {displayArticles.map((article) => (
                <div key={article.articleId} class='relative border-b border-line py-4'>
                  <h2 class='text-lg font-bold text-ink'>
                    <a
                      href={articleHref(article, authorUsername)}
                      class="after:content-[''] after:absolute after:inset-0"
                    >
                      {article.title}
                    </a>
                  </h2>
                  <p class='text-sm text-muted'>
                    {article.publishedAt && formatDate(article.publishedAt)}
                  </p>
                  {article.authorUsername && (
                    <a
                      href={`/articles?author=${encodeURIComponent(article.authorUsername)}`}
                      class={`${linkClass} relative z-10 inline-flex min-h-11 items-center text-sm`}
                    >
                      @{article.authorUsername}
                    </a>
                  )}
                </div>
              ))}
            </div>
          );
        }

        // Logged-in users: full admin view
        return (
          <div>
            {displayArticles.map((article) => (
              <div key={article.articleId} class='border-b border-line py-4'>
                <a
                  href={articleHref(article, authorUsername)}
                  class='block truncate text-lg font-bold text-ink hover:underline'
                >
                  {article.title}
                </a>
                <p class='flex flex-wrap items-center gap-x-3 text-xs text-muted'>
                  {getStatusBadge(article.status)}
                  <span>
                    {article.publishedAt
                      ? `${formatDate(article.publishedAt)}に公開`
                      : `作成: ${formatDate(article.createdAt)}`}
                  </span>
                </p>
                <div class='flex items-center gap-5'>
                  {article.status === 'draft' || article.status === 'unpublished'
                    ? (
                      <button
                        type='button'
                        onClick={() => handlePublish(article.articleId)}
                        disabled={article.isPublishing}
                        class={textButtonClass}
                      >
                        {article.isPublishing ? '公開中...' : '公開'}
                      </button>
                    )
                    : (
                      <button
                        type='button'
                        onClick={() => handleUnpublish(article.articleId)}
                        disabled={article.isUnpublishing}
                        class={textButtonClass}
                      >
                        {article.isUnpublishing ? '処理中...' : '非公開にする'}
                      </button>
                    )}
                  <button
                    type='button'
                    onClick={() => handleDelete(article.articleId)}
                    disabled={article.isDeleting}
                    class={dangerTextButtonClass}
                  >
                    {article.isDeleting ? '削除中...' : '削除'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {!isPublicView && showCreateModal && (
        <div class={dialogOverlayClass} onClick={() => setShowCreateModal(false)}>
          <div class={dialogClass} onClick={(e) => e.stopPropagation()}>
            <h2 class='mb-4 text-lg font-bold text-ink'>新しい記事を作成</h2>

            {createError && <Notice tone='error' class='mb-3'>{createError}</Notice>}

            <div class='space-y-4'>
              <div>
                <label for='article-post-id' class={labelClass}>投稿ID</label>
                <input
                  id='article-post-id'
                  type='text'
                  value={newArticlePostId}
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
                  onInput={(e) => setNewArticleTitle((e.target as HTMLInputElement).value)}
                  maxLength={200}
                  class={inputClass}
                />
              </div>
            </div>

            <div class='mt-5 flex justify-end gap-3'>
              <button
                type='button'
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateError(null);
                }}
                class={textButtonClass}
                disabled={isCreating}
              >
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
          </div>
        </div>
      )}
    </div>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<ArticlesPage />, root);
}
