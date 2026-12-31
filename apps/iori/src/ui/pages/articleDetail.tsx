import { useEffect, useState } from 'hono/jsx';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { Article } from '../../domain/article/article.ts';
import type { PostWithAuthor } from '../../domain/post/post.ts';
import { failureMessage, toApiError } from '../api/mastodonClient.ts';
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
import { PostChange } from '../hooks/postChange.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { postToStatus } from '../legacyConversion.ts';
import type { SentDraft } from '../router/draftSending.ts';
import { postChangeLog } from '../router/postChanges.ts';
import type { ScreenProps } from '../router/screen.ts';
import { savedKind } from '../router/screenStore.ts';
import { useDraftSending } from '../router/useDraftSending.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { useSendFailure } from '../router/useSendFailure.ts';

type ArticleData = {
  article: Article;
  thread: PostWithAuthor[];
  body?: { html: string; updatedAt: number };
};

type ArticleDraft = Readonly<{ title: string; markdown: string; baseUpdatedAt: number }>;

const statusesKind = savedKind<readonly Status[]>({
  countOf: (statuses) => statuses.length,
  withPostChange: (statuses, change) => PostChange.applyToStatuses(statuses, change),
});

const getIsLoggedIn = (): boolean => {
  const root = document.getElementById('root');
  return root?.dataset.isLoggedIn === 'true';
};

const articleIdOfPath = (pathname: string): string | undefined => {
  const pathParts = pathname.split('/');
  const articlesIndex = pathParts.indexOf('articles');
  return pathParts[articlesIndex + 1];
};

export const ArticleDetailScreen = ({ pathname }: ScreenProps) => {
  const articleId = articleIdOfPath(pathname);
  const [data, setData] = useScreenState<ArticleData | null>('article:data', () => null);
  const [isLoading, setIsLoading] = useState(data === null);
  const [error, setError] = useState<string | null>(null);
  const [isLoggedIn] = useState(() => getIsLoggedIn());
  const [threadStatuses, setThreadStatuses] = useScreenState<readonly Status[]>(
    'article:thread',
    () => [],
    statusesKind,
  );
  const threadActions = useStatusListActions();
  const [isPublishing, setIsPublishing] = useState(false);
  const [isUnpublishing, setIsUnpublishing] = useState(false);
  const [draft, setDraft] = useScreenState<ArticleDraft | undefined>('article:draft', () => undefined);
  const [isLoadingEdit, setIsLoadingEdit] = useState(false);
  const saving = useDraftSending('article:edit:' + articleId, () => setDraft(undefined));
  const isSaving = saving.isSending;
  const reportFailure = useSendFailure();
  const [saveError, setSaveError] = useState('');

  const changeDraft = (change: Partial<ArticleDraft>) => setDraft((prev) => prev && { ...prev, ...change });

  const fetchArticle = async () => {
    if (!articleId) {
      setError('記事が見つかりません');
      setIsLoading(false);
      return;
    }

    const startedAt = Date.now();
    try {
      const res = await fetch(`/api/iori/v1/articles/${articleId}`);
      const result = await res.json();

      if ('error' in result) {
        setData(null);
        setError(result.error);
      } else {
        setData(result);
        setThreadStatuses(postChangeLog.replayOnStatuses(result.thread.map(postToStatus), startedAt));
      }
    } catch (err) {
      // 前に取得した記事があれば、通信に失敗しても残す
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
      if (!res.ok) throw await toApiError(res);
      const result = await res.json();
      setData((prev) => (prev ? { ...prev, article: result.article } : null));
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
      if (!res.ok) throw await toApiError(res);
      const result = await res.json();
      setData((prev) => (prev ? { ...prev, article: result.article } : null));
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
      if (!res.ok) throw await toApiError(res);
      const result = await res.json();
      setSaveError('');
      setDraft({ title: result.title, markdown: result.markdown, baseUpdatedAt: result.updatedAt });
    } catch (err) {
      console.error('Failed to load the article:', err);
      showToast(failureMessage('本文の読み込み', err), 'error');
    } finally {
      setIsLoadingEdit(false);
    }
  };

  const handleSave = async () => {
    if (!data || draft === undefined || !saving.start()) return;

    setSaveError('');
    let saved: SentDraft<undefined> | undefined;
    try {
      const res = await fetch(`/api/iori/v1/articles/${data.article.articleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      if (!res.ok) throw await toApiError(res);
      await fetchArticle();
      saved = { value: undefined };
    } catch (err) {
      console.error('Failed to save the article:', err);
      reportFailure(failureMessage('保存', err), setSaveError);
    } finally {
      saving.finish(saved);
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

  if (error && data === null) {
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

  if (draft !== undefined) {
    return (
      <div>
        <PageHeader title='記事を編集'>
          <button type='button' onClick={() => setDraft(undefined)} disabled={isSaving} class={textButtonClass}>
            キャンセル
          </button>
          <button
            type='button'
            onClick={handleSave}
            disabled={isSaving || draft.title.trim() === '' || draft.markdown.trim() === ''}
            class={primaryButtonClass}
          >
            {isSaving ? '保存中...' : '保存'}
          </button>
        </PageHeader>
        <div class={`${cardClass} space-y-3 p-3 md:p-4`}>
          {saveError !== '' && <Notice tone='error'>{saveError}</Notice>}
          <input
            type='text'
            value={draft.title}
            maxLength={200}
            disabled={isSaving}
            aria-label='タイトル'
            placeholder='タイトル'
            onInput={(e) => changeDraft({ title: (e.target as HTMLInputElement).value })}
            class={`${inputClass} font-bold`}
          />
          <MarkdownEditor
            value={draft.markdown}
            onChange={(markdown) => changeDraft({ markdown })}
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
