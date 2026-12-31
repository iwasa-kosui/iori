import { useCallback, useEffect, useRef, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { readTimeZone } from '../api/instanceSettings.ts';
import {
  isMastodonApiError,
  isUnauthorizedError,
  searchRemoteStatuses,
  searchStatuses,
  type SearchStatusesResult,
  summarizeTimeline,
  type TimelineSummary,
} from '../api/mastodonClient.ts';
import { updateStatusesByPostId } from '../api/status.ts';
import {
  buildSummaryRequest,
  summaryErrorMessage,
  summaryPeriodLabel,
  summaryResultLabel,
  summaryTargetLabel,
} from '../api/summary.ts';
import { BlueskyActorSearchResults, BlueskyPostSearchResults } from '../components/BlueskySearchResults.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import {
  cardClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  sectionHeadingClass,
  textButtonClass,
} from '../components/styles.ts';
import { SummaryText } from '../components/SummaryText.tsx';
import { TabList } from '../components/Tabs.tsx';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { registerShortcuts } from '../keyboard/keyboard.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { isRemoteImportFailure, type RemoteImportResult, remoteSearchUrl } from './searchRemoteUrl.ts';
import {
  parseSearchSource,
  SEARCH_SOURCE_TABS,
  type SearchSource,
  shouldRerunIoriSearch,
  withSearchSource,
} from './searchSource.ts';
import { updateSearchedStatuses, updateSummaryCitations } from './searchStatusUpdate.ts';

const noticeClass = 'text-sm text-muted';

const redirectToSignIn = () => {
  window.location.href = '/sign-in';
};

const SearchPage = () => {
  useListShortcuts('posts');
  const timeZone = readTimeZone(document);
  const [source, setSource] = useState<SearchSource>(() => parseSearchSource(window.location.search));
  const [submitted, setSubmitted] = useState({ q: '', seq: 0 });
  const [query, setQuery] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [searched, setSearched] = useState<SearchStatusesResult | null>(null);
  const [searchedQuery, setSearchedQuery] = useState('');
  const isSearchingRef = useRef(false);
  const lastIoriQueryRef = useRef<string | undefined>(undefined);
  const isSummarizingRef = useRef(false);
  const [isSearching, setIsSearching] = useState(false);
  const [remoteStatuses, setRemoteStatuses] = useState<readonly Status[]>([]);
  const [isLoadingRemote, setIsLoadingRemote] = useState(false);
  const [remoteImportResult, setRemoteImportResult] = useState<RemoteImportResult | undefined>(undefined);
  const remoteSeqRef = useRef(0);
  const [searchError, setSearchError] = useState('');
  const [summary, setSummary] = useState<{ result: TimelineSummary; target: string } | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState('');

  const queryRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focusQuery = () => {
      queryRef.current?.focus();
      return true;
    };
    if (window.location.hash === '#focus') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      focusQuery();
    }
    return registerShortcuts({ search: focusQuery });
  }, []);

  const updateStatus = useCallback((postId: string, updater: (status: Status) => Status) => {
    setSearched((prev) => updateSearchedStatuses(prev, postId, updater));
    setRemoteStatuses((prev) => updateStatusesByPostId(prev, postId, updater));
    setSummary((prev) => updateSummaryCitations(prev, postId, updater));
  }, []);

  const actions = useStatusListActions(updateStatus);
  const reply = useReplyDialog();

  useEffect(() => {
    const handlePopState = () => setSource(parseSearchSource(window.location.search));
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectSource = (next: SearchSource) => {
    if (next === source) return;
    window.history.pushState(null, '', `${window.location.pathname}${withSearchSource(window.location.search, next)}`);
    setSource(next);
  };

  const nextRemoteSeq = (): number => {
    const next = (remoteSeqRef.current ?? 0) + 1;
    remoteSeqRef.current = next;
    return next;
  };

  const loadRemoteStatuses = async (url: string) => {
    const seq = nextRemoteSeq();
    setRemoteStatuses([]);
    setRemoteImportResult(undefined);
    setIsLoadingRemote(true);
    try {
      const statuses = await searchRemoteStatuses(url);
      if (seq === remoteSeqRef.current) {
        setRemoteStatuses(statuses);
        setRemoteImportResult({ kind: 'loaded', count: statuses.length });
      }
    } catch (error) {
      if (isUnauthorizedError(error)) {
        redirectToSignIn();
      } else if (seq === remoteSeqRef.current) {
        setRemoteImportResult({ kind: 'failed' });
      }
    } finally {
      if (seq === remoteSeqRef.current) setIsLoadingRemote(false);
    }
  };

  const clearRemoteStatuses = () => {
    nextRemoteSeq();
    setRemoteStatuses([]);
    setRemoteImportResult(undefined);
    setIsLoadingRemote(false);
  };

  const runSearch = async (q: string) => {
    if (isSearchingRef.current) return;
    lastIoriQueryRef.current = q;
    isSearchingRef.current = true;
    setIsSearching(true);
    setSearchError('');
    const remoteUrl = remoteSearchUrl(q, window.location.host);
    if (remoteUrl === undefined) clearRemoteStatuses();
    else void loadRemoteStatuses(remoteUrl);
    try {
      setSearched(await searchStatuses(q));
      setSearchedQuery(q);
    } catch (error) {
      if (isUnauthorizedError(error)) {
        redirectToSignIn();
        return;
      }
      setSearched(null);
      setSearchedQuery('');
      setSearchError(
        error instanceof TypeError ? '通信に失敗しました。もう一度お試しください。' : '検索に失敗しました。',
      );
    } finally {
      isSearchingRef.current = false;
      setIsSearching(false);
    }
  };

  const handleSearch = async (event: Event) => {
    event.preventDefault();
    if (isSearchingRef.current) return;
    const q = query.trim();
    if (q === '') {
      setSearched(null);
      setSearchedQuery('');
      setSearchError('検索語を入力してください。');
      return;
    }
    await runSearch(q);
  };

  useEffect(() => {
    if (source === 'iori' && shouldRerunIoriSearch(submitted.q, lastIoriQueryRef.current ?? undefined)) {
      void runSearch(submitted.q);
    }
  }, [source]);

  const handleSubmit = (event: Event) => {
    setSubmitted((prev) => ({ q: query.trim(), seq: prev.seq + 1 }));
    if (source === 'iori') return handleSearch(event);
    event.preventDefault();
  };

  const handleClearSearch = () => {
    setSearched(null);
    setSearchedQuery('');
    clearRemoteStatuses();
  };

  const handleSummarize = async () => {
    if (isSummarizingRef.current) return;
    const request = buildSummaryRequest({ query: searchedQuery, since, until, timeZone });
    if (!request.ok) {
      setSummary(null);
      setSummaryError(request.message);
      return;
    }
    const target = searchedQuery.trim();
    isSummarizingRef.current = true;
    setIsSummarizing(true);
    setSummaryError('');
    try {
      setSummary({ result: await summarizeTimeline(request.body), target });
    } catch (error) {
      if (isUnauthorizedError(error)) {
        redirectToSignIn();
        return;
      }
      setSummary(null);
      setSummaryError(
        isMastodonApiError(error)
          ? summaryErrorMessage(error.status, error.retryAfterSeconds, new Date(), timeZone)
          : summaryErrorMessage(undefined, undefined, new Date(), timeZone),
      );
    } finally {
      isSummarizingRef.current = false;
      setIsSummarizing(false);
    }
  };

  const remoteIds = new Set(remoteStatuses.map((status) => status.id));
  const ownStatuses = searched === null ? [] : searched.statuses.filter((status) => !remoteIds.has(status.id));

  return (
    <section class='mb-8'>
      <PageHeader title='検索' />

      <form class='mb-3 flex gap-2' onSubmit={handleSubmit}>
        <input
          ref={queryRef}
          type='search'
          class={`${inputClass} !bg-paper shadow-card`}
          placeholder='検索語'
          aria-label='検索語'
          maxLength={300}
          value={query}
          onInput={(event: Event) => setQuery((event.target as HTMLInputElement).value)}
        />
        <button type='submit' class={primaryButtonClass} disabled={isSearching}>検索</button>
      </form>

      <TabList
        idPrefix='search'
        label='検索の対象'
        tabs={SEARCH_SOURCE_TABS.map((tab) => ({ id: tab.source, label: tab.label }))}
        selected={source}
        onSelect={handleSelectSource}
        // 390px の幅で3つのタブがはみ出さないようにする
        class='mb-4 [&>button]:px-3 [&>button]:text-sm sm:[&>button]:px-4 sm:[&>button]:text-base'
      />

      {source === 'bluesky-posts' && <BlueskyPostSearchResults submitted={submitted} />}
      {source === 'bluesky-actors' && <BlueskyActorSearchResults submitted={submitted} />}

      {source === 'iori' && (
        <>
          <FediverseReplyModal dialog={reply} />
          <section class={`${cardClass} mb-3 space-y-3 p-4`}>
            <h2 class='text-base font-bold text-ink'>要約</h2>
            <div class='grid grid-cols-1 gap-3 sm:grid-cols-2'>
              <label class={labelClass}>
                {summaryPeriodLabel('開始', timeZone)}
                <input
                  type='datetime-local'
                  class={inputClass}
                  value={since}
                  onInput={(event: Event) => setSince((event.target as HTMLInputElement).value)}
                />
              </label>
              <label class={labelClass}>
                {summaryPeriodLabel('終了', timeZone)}
                <input
                  type='datetime-local'
                  class={inputClass}
                  value={until}
                  onInput={(event: Event) => setUntil((event.target as HTMLInputElement).value)}
                />
              </label>
            </div>
            {searchedQuery === ''
              ? <p class={hintClass}>期間は7日以内です</p>
              : <p class='text-sm text-ink'>{summaryTargetLabel(searchedQuery)}</p>}
            <div class='flex flex-wrap items-center gap-x-4'>
              <button type='button' class={secondaryButtonClass} disabled={isSummarizing} onClick={handleSummarize}>
                {isSummarizing ? '要約しています' : '要約する'}
              </button>
              {searchedQuery !== '' && (
                <button type='button' class={textButtonClass} disabled={isSearching} onClick={handleClearSearch}>
                  検索結果を消去
                </button>
              )}
            </div>
            {summaryError !== '' && <Notice tone='error'>{summaryError}</Notice>}
            {summary !== null && (
              <div class='space-y-3'>
                <p class='text-ink'>{summaryResultLabel(summary.target)}</p>
                {summary.result.summary === null
                  ? <p class='text-muted'>要約できる投稿がありません</p>
                  : <SummaryText summary={summary.result.summary} citations={summary.result.citations} />}
                <p class={noticeClass}>今日の残り回数: {summary.result.remaining_today} 回</p>
                {summary.result.truncated && <p class={noticeClass}>投稿が多いため一部だけを要約しました</p>}
                {summary.result.excluded_non_public_count >= 1 && (
                  <p class={noticeClass}>
                    ダイレクトメッセージと公開範囲が不明な投稿 {summary.result.excluded_non_public_count}{' '}
                    件は要約に含めていません
                  </p>
                )}
                {summary.result.citations.length > 0 && (
                  <ol class='[&_article]:bg-field [&_article]:shadow-none'>
                    {summary.result.citations.map((citation) => (
                      <li key={citation.n}>
                        <p class={noticeClass}>[{citation.n}]</p>
                        <PostView
                          status={citation.status}
                          isLoggedIn
                          {...statusActionProps(actions)}
                          onReply={reply.openReplyDialog}
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </section>

          {searchError !== '' && <Notice tone='error' class='py-4'>{searchError}</Notice>}
          {isSearching && <Loading />}
          {isLoadingRemote && (
            <p role='status' class='py-4 text-sm text-muted'>
              相手のサーバーから投稿を読み込んでいます
            </p>
          )}
          {!isLoadingRemote && isRemoteImportFailure(remoteImportResult) && (
            <p role='status' class='py-4 text-sm text-muted'>
              相手のサーバーから投稿を取り込めませんでした
            </p>
          )}
          {remoteStatuses.length > 0 && (
            <div>
              <h2 class={sectionHeadingClass}>相手のサーバーの投稿</h2>
              {remoteStatuses.map((status) => (
                <PostView
                  key={status.id}
                  status={status}
                  isLoggedIn
                  {...statusActionProps(actions)}
                  onReply={reply.openReplyDialog}
                />
              ))}
            </div>
          )}
          {searched !== null && !isSearching && (
            <div>
              <div class={`${noticeClass} mb-3 px-1`}>
                <p>使った語: {[...searched.terms.original, ...searched.terms.expanded].join(' / ')}</p>
                {searched.expansion === 'failed' && <p>検索語の展開に失敗したため、入力した語だけで検索しました</p>}
              </div>
              {ownStatuses.length > 0
                ? ownStatuses.map((status) => (
                  <PostView
                    key={status.id}
                    status={status}
                    isLoggedIn
                    {...statusActionProps(actions)}
                    onReply={reply.openReplyDialog}
                  />
                ))
                : remoteStatuses.length > 0
                ? null
                : <EmptyText>該当する投稿はありません</EmptyText>}
            </div>
          )}
        </>
      )}
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<SearchPage />, root);
}
