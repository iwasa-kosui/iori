import { useEffect, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { Article } from '../../domain/article/article.ts';
import type { PostWithAuthor } from '../../domain/post/post.ts';
import { failureMessage, japaneseMessageOr } from '../api/mastodonClient.ts';
import { updateStatusesByPostId } from '../api/status.ts';
import { MarkdownEditor } from '../components/MarkdownEditor.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostView } from '../components/PostView.tsx';
import { likeRepostActionProps } from '../components/statusActionProps.ts';
import {
  cardClass,
  inputClass,
  linkClass,
  postContentClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
import { showToast } from '../components/toast.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { postToStatus } from '../legacyConversion.ts';

type ArticleData = {
  article: Article;
  thread: PostWithAuthor[];
  body?: { html: string; updatedAt: number };
};

const getIsLoggedIn = (): boolean => {
  const root = document.getElementById('root');
  return root?.dataset.isLoggedIn === 'true';
};

const ArticleDetailPage = () => {
  const [data, setData] = useState<ArticleData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoggedIn] = useState(() => getIsLoggedIn());
  const [threadStatuses, setThreadStatuses] = useState<readonly Status[]>([]);
  const threadActions = useStatusListActions((postId, updater) =>
    setThreadStatuses((prev) => updateStatusesByPostId(prev, postId, updater))
  );
  const [isPublishing, setIsPublishing] = useState(false);
  const [isUnpublishing, setIsUnpublishing] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isLoadingEdit, setIsLoadingEdit] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editMarkdown, setEditMarkdown] = useState('');
  const [editBaseUpdatedAt, setEditBaseUpdatedAt] = useState(0);

  const getArticleIdFromUrl = () => {
    const pathParts = window.location.pathname.split('/');
    const articlesIndex = pathParts.indexOf('articles');
    return pathParts[articlesIndex + 1];
  };

  const fetchArticle = async () => {
    const articleId = getArticleIdFromUrl();
    if (!articleId) {
      setError('記事が見つかりません');
      setIsLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/iori/v1/articles/${articleId}`);
      const result = await res.json();

      if ('error' in result) {
        setError(result.error);
      } else {
        setData(result);
        setThreadStatuses(result.thread.map(postToStatus));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchArticle();
  }, []);

  const handlePublish = async () => {
    if (!data) return;

    setIsPublishing(true);
    try {
      const res = await fetch(`/api/iori/v1/articles/${data.article.articleId}/publish`, {
        method: 'POST',
      });
      const result = await res.json();

      if ('error' in result) {
        console.error('Failed to publish the article:', result.error);
        showToast(japaneseMessageOr(result.error, '公開に失敗しました。もう一度お試しください。'), 'error');
      } else {
        setData((prev) => (prev ? { ...prev, article: result.article } : null));
      }
    } catch (err) {
      console.error('Failed to publish the article:', err);
      showToast(failureMessage('公開', err), 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!data) return;

    setIsUnpublishing(true);
    try {
      const res = await fetch(`/api/iori/v1/articles/${data.article.articleId}/unpublish`, {
        method: 'POST',
      });
      const result = await res.json();

      if ('error' in result) {
        console.error('Failed to unpublish the article:', result.error);
        showToast(japaneseMessageOr(result.error, '非公開への変更に失敗しました。もう一度お試しください。'), 'error');
      } else {
        setData((prev) => (prev ? { ...prev, article: result.article } : null));
      }
    } catch (err) {
      console.error('Failed to unpublish the article:', err);
      showToast(failureMessage('非公開への変更', err), 'error');
    } finally {
      setIsUnpublishing(false);
    }
  };

  const handleStartEdit = async () => {
    if (!data) return;

    setIsLoadingEdit(true);
    try {
      const res = await fetch(`/api/iori/v1/articles/${data.article.articleId}/edit`);
      const result = await res.json();

      if ('error' in result) {
        console.error('Failed to load the article:', result.error);
        showToast(japaneseMessageOr(result.error, '本文の読み込みに失敗しました。もう一度お試しください。'), 'error');
      } else {
        setEditTitle(result.title);
        setEditMarkdown(result.markdown);
        setEditBaseUpdatedAt(result.updatedAt);
        setSaveError('');
        setIsEditing(true);
      }
    } catch (err) {
      console.error('Failed to load the article:', err);
      showToast(failureMessage('本文の読み込み', err), 'error');
    } finally {
      setIsLoadingEdit(false);
    }
  };

  const handleSave = async () => {
    if (!data) return;

    setIsSaving(true);
    setSaveError('');
    try {
      const res = await fetch(`/api/iori/v1/articles/${data.article.articleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editTitle, markdown: editMarkdown, baseUpdatedAt: editBaseUpdatedAt }),
      });
      const result = await res.json();

      if ('error' in result) {
        console.error('Failed to save the article:', result.error);
        setSaveError(japaneseMessageOr(result.error, '保存に失敗しました。もう一度お試しください。'));
      } else {
        await fetchArticle();
        setIsEditing(false);
      }
    } catch (err) {
      console.error('Failed to save the article:', err);
      setSaveError(failureMessage('保存', err));
    } finally {
      setIsSaving(false);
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

  if (isLoading) {
    return <Loading />;
  }

  if (error) {
    return (
      <div class='py-8 text-center'>
        <Notice tone='error'>{error}</Notice>
        <a href='/articles' class={`${linkClass} inline-flex min-h-11 items-center text-sm`}>記事一覧に戻る</a>
      </div>
    );
  }

  if (!data) {
    return (
      <div class='py-8 text-center'>
        <p class='text-sm text-muted'>記事が見つかりませんでした</p>
        <a href='/articles' class={`${linkClass} inline-flex min-h-11 items-center text-sm`}>記事一覧に戻る</a>
      </div>
    );
  }

  const { article, thread, body } = data;
  const canEdit = isLoggedIn
    && (article.status === 'draft' || article.status === 'unpublished')
    && article.rootPostId === null
    && body !== undefined;

  if (isEditing) {
    return (
      <div>
        <PageHeader title='記事を編集'>
          <button type='button' onClick={() => setIsEditing(false)} disabled={isSaving} class={textButtonClass}>
            キャンセル
          </button>
          <button
            type='button'
            onClick={handleSave}
            disabled={isSaving || editTitle.trim() === '' || editMarkdown.trim() === ''}
            class={primaryButtonClass}
          >
            {isSaving ? '保存中...' : '保存'}
          </button>
        </PageHeader>
        <div class={`${cardClass} space-y-3 p-3 md:p-4`}>
          {saveError !== '' && <Notice tone='error'>{saveError}</Notice>}
          <input
            type='text'
            value={editTitle}
            maxLength={200}
            disabled={isSaving}
            aria-label='タイトル'
            placeholder='タイトル'
            onInput={(e) => setEditTitle((e.target as HTMLInputElement).value)}
            class={`${inputClass} font-bold`}
          />
          <MarkdownEditor
            value={editMarkdown}
            onChange={setEditMarkdown}
            disabled={isSaving}
            placeholder='本文（Markdown）'
            minHeight='400px'
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title='記事' back={{ href: '/articles', label: '記事一覧' }}>
        {isLoggedIn && (
          <>
            {canEdit && (
              <button type='button' onClick={handleStartEdit} disabled={isLoadingEdit} class={secondaryButtonClass}>
                {isLoadingEdit ? '読み込み中...' : '編集'}
              </button>
            )}
            {article.status === 'draft' || article.status === 'unpublished'
              ? (
                <button type='button' onClick={handlePublish} disabled={isPublishing} class={primaryButtonClass}>
                  {isPublishing ? '公開中...' : '公開'}
                </button>
              )
              : (
                <button type='button' onClick={handleUnpublish} disabled={isUnpublishing} class={secondaryButtonClass}>
                  {isUnpublishing ? '処理中...' : '非公開にする'}
                </button>
              )}
          </>
        )}
      </PageHeader>

      <article class={body !== undefined ? `${cardClass} p-4 md:p-6` : ''}>
        <header class={`mb-4 ${body !== undefined ? '' : 'px-1'}`}>
          <h2 class='break-words text-2xl font-bold text-ink'>{article.title}</h2>
          <p class='mt-1 text-sm text-muted'>
            {article.publishedAt ? formatDate(article.publishedAt) : formatDate(article.createdAt)}
          </p>
        </header>

        {body !== undefined
          ? <div class={postContentClass} dangerouslySetInnerHTML={{ __html: body.html }} />
          : thread.length === 0
          ? <EmptyText>スレッドが見つかりませんでした</EmptyText>
          : (
            <div>
              {threadStatuses.map((status) => (
                <PostView
                  key={status.id}
                  status={status}
                  {...likeRepostActionProps(isLoggedIn ? threadActions : undefined)}
                />
              ))}
            </div>
          )}
      </article>
    </div>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<ArticleDetailPage />, root);
}
