import { useCallback, useEffect, useRef, useState } from 'hono/jsx';

import type { IoriBlueskyActorBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  blueskyFeedInfoFailureMessage,
  blueskyFeedLabel,
  blueskyFeedPostsFailureMessage,
  blueskyFeedUrlFailureMessage,
  blueskyListMembersFailureMessage,
  blueskySavedFeedsFailureMessage,
  type BlueskySavedFeedView,
  fetchBlueskyFeedInfo,
  fetchBlueskyFeedPosts,
  fetchBlueskyListMembers,
  fetchBlueskySavedFeeds,
  resolveBlueskyFeedUrl,
} from '../api/blueskyFeedClient.ts';
import { blueskyActorPagePath } from '../api/blueskyLinks.ts';
import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { BlueskyActorRow } from '../components/BlueskyActorRow.tsx';
import { BlueskyPostList } from '../components/BlueskyPostList.tsx';
import { BlueskyStatusNotice } from '../components/BlueskyStatusNotice.tsx';
import { EmptyText, LoadFailure, Loading, Notice } from '../components/Notice.tsx';
import { PagedList } from '../components/PagedList.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { inputClass, secondaryButtonClass } from '../components/styles.ts';
import { TabList } from '../components/Tabs.tsx';
import { isStaleGeneration, startGeneration } from '../hooks/generation.ts';
import { PostChange } from '../hooks/postChange.ts';
import { useBlueskyStatus } from '../hooks/useBlueskyStatus.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { savedKind } from '../router/screenStore.ts';
import { pushScreenUrl, replaceScreenUrl } from '../router/screenUrl.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useScreenNavigation } from '../router/useScreenNavigation.ts';
import { useScreenState } from '../router/useScreenState.ts';
import {
  type BlueskyFeedView,
  fallbackFeedUriOf,
  feedUriOfSearch,
  feedViewOfSearch,
  selectedFeedOf,
  shownFeedsOf,
  unsavedFeedUriOf,
  withFeedUri,
  withFeedView,
} from './blueskyFeedSelection.ts';

type FeedsState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'error'; message: string }>
  | Readonly<{ kind: 'ready'; feeds: readonly BlueskySavedFeedView[] }>;

const savedFeedsKind = savedKind<FeedsState>({
  scope: 'path',
  countOf: (state) => state.kind === 'ready' ? state.feeds.length : 0,
  toSaved: (state) => state.kind === 'ready' ? state : undefined,
});
const draftKind = savedKind<string>({ scope: 'path' });

const emptyPostsMessageOf = (feed: BlueskySavedFeedView): string =>
  feed.kind === 'list' ? 'このリストにはまだ投稿がありません' : 'このフィードにはまだ投稿がありません';

const VIEW_TABS: readonly Readonly<{ view: BlueskyFeedView; label: string }>[] = [
  { view: 'posts', label: '投稿' },
  { view: 'members', label: 'メンバー' },
];

const actorKey = (actor: IoriBlueskyActorBody): string => actor.did;

const feedPostsFailureMessage = (error: unknown, kind: 'first' | 'more'): string =>
  blueskyFeedPostsFailureMessage(error, kind, 'feed');

const listPostsFailureMessage = (error: unknown, kind: 'first' | 'more'): string =>
  blueskyFeedPostsFailureMessage(error, kind, 'list');

const FeedBadge = ({ children }: Readonly<{ children: string }>) => (
  <span class='whitespace-nowrap text-xs font-normal text-muted'>{children}</span>
);

const FeedTabLabel = ({ feed, unsaved }: Readonly<{ feed: BlueskySavedFeedView; unsaved: boolean }>) => {
  const label = blueskyFeedLabel(feed);
  return (
    <span class='flex items-center gap-2' title={feed.description}>
      {feed.avatar !== undefined
        ? <img src={feed.avatar} alt='' class='h-6 w-6 rounded-full object-cover' />
        : (
          <span class='flex h-6 w-6 items-center justify-center rounded-full bg-line text-xs font-bold text-ink'>
            {label.charAt(0).toUpperCase()}
          </span>
        )}
      <span class='whitespace-nowrap'>{label}</span>
      {feed.kind === 'list' && <FeedBadge>リスト</FeedBadge>}
      {unsaved && <FeedBadge>未保存</FeedBadge>}
    </span>
  );
};

export const FeedViewSwitch = (
  { view, onSelect }: Readonly<{ view: BlueskyFeedView; onSelect: (view: BlueskyFeedView) => void }>,
) => (
  <TabList
    idPrefix='feed-view'
    label='リストの表示'
    tabs={VIEW_TABS.map((tab) => ({ id: tab.view, label: tab.label }))}
    selected={view}
    onSelect={onSelect}
    class='mb-2'
  />
);

export const FeedUrlFormView = (
  { value, submitting, error, onInput, onSubmit }: Readonly<{
    value: string;
    submitting: boolean;
    error: string | undefined;
    onInput: (value: string) => void;
    onSubmit: (event: Event) => void;
  }>,
) => (
  <form class='mb-4' onSubmit={onSubmit}>
    <div class='flex gap-2'>
      <input
        type='url'
        class={`${inputClass} !bg-paper shadow-card`}
        placeholder='bsky.app のフィードやリストの URL を開く'
        aria-label='bsky.app のフィードやリストの URL を開く'
        maxLength={300}
        value={value}
        onInput={(event: Event) => onInput((event.target as HTMLInputElement).value)}
      />
      <button type='submit' class={secondaryButtonClass} disabled={submitting}>
        開く
      </button>
    </div>
    {error !== undefined && <Notice tone='error' class='mt-2'>{error}</Notice>}
  </form>
);

const FeedUrlForm = ({ onResolved }: Readonly<{ onResolved: (uri: string) => void }>) => {
  const [value, setValue] = useScreenState('feeds:urlDraft', () => '', draftKind);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const handleSubmit = async (event: Event) => {
    event.preventDefault();
    const url = value.trim();
    if (url === '' || submitting) return;
    setSubmitting(true);
    setError(undefined);
    try {
      onResolved(await resolveBlueskyFeedUrl(url));
      setValue('');
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        leaveForSignIn();
        return;
      }
      console.error('Failed to resolve the Bluesky feed URL:', cause);
      setError(blueskyFeedUrlFailureMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FeedUrlFormView
      value={value}
      submitting={submitting}
      error={error}
      onInput={setValue}
      onSubmit={handleSubmit}
    />
  );
};

const FeedsContent = () => {
  const [state, setState, isRestored] = useScreenState<FeedsState>(
    'feeds:list',
    () => ({ kind: 'loading' }),
    savedFeedsKind,
  );
  const [requestedUri, setRequestedUri] = useState(() => feedUriOfSearch(window.location.search));
  const [requestedView, setRequestedView] = useState(() => feedViewOfSearch(window.location.search));
  const [unsavedFeed, setUnsavedFeed] = useScreenState<BlueskySavedFeedView | undefined>(
    'feeds:unsavedFeed',
    () => undefined,
  );
  const [unsavedError, setUnsavedError] = useState<Readonly<{ uri: string; message: string }> | undefined>(undefined);
  const [unsavedAttempt, setUnsavedAttempt] = useState(0);
  const generationRef = useRef<number | null>(null);
  const unsavedGenerationRef = useRef<number | null>(null);
  const navigation = useScreenNavigation();

  const loadFeeds = useCallback(async (keepsShown: boolean) => {
    const generation = startGeneration(generationRef);
    if (!keepsShown) setState({ kind: 'loading' });
    try {
      const feeds = await fetchBlueskySavedFeeds();
      if (isStaleGeneration(generationRef, generation)) return;
      setState({ kind: 'ready', feeds });
    } catch (error) {
      if (isStaleGeneration(generationRef, generation)) return;
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      console.error('Failed to load saved Bluesky feeds:', error);
      if (!keepsShown) setState({ kind: 'error', message: blueskySavedFeedsFailureMessage(error) });
    }
  }, []);

  useEffect(() => {
    void loadFeeds(isRestored);
  }, [loadFeeds]);

  useEffect(() => {
    const handlePopState = () => {
      setRequestedUri(feedUriOfSearch(window.location.search));
      setRequestedView(feedViewOfSearch(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const savedFeeds = state.kind === 'ready' ? state.feeds : [];
  const unsavedUri = state.kind === 'ready' ? unsavedFeedUriOf(savedFeeds, requestedUri) : undefined;
  const loadedUnsavedUri = unsavedFeed?.uri;

  useEffect(() => {
    if (unsavedUri === undefined || loadedUnsavedUri === unsavedUri) {
      startGeneration(unsavedGenerationRef);
      return;
    }
    const generation = startGeneration(unsavedGenerationRef);
    setUnsavedError(undefined);
    fetchBlueskyFeedInfo(unsavedUri).then((feed) => {
      if (!isStaleGeneration(unsavedGenerationRef, generation)) setUnsavedFeed(feed);
    }, (error: unknown) => {
      if (isStaleGeneration(unsavedGenerationRef, generation)) return;
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      console.error('Failed to load the unsaved Bluesky feed:', error);
      setUnsavedError({ uri: unsavedUri, message: blueskyFeedInfoFailureMessage(error) });
    });
  }, [unsavedUri, loadedUnsavedUri, unsavedAttempt]);

  const shownFeeds = shownFeedsOf(savedFeeds, unsavedFeed);
  const isUnsavedPending = unsavedUri !== undefined && loadedUnsavedUri !== unsavedUri;
  const selected = isUnsavedPending ? undefined : selectedFeedOf(shownFeeds, requestedUri);
  const selectedUri = selected?.uri;
  const view = selected?.kind === 'list' ? requestedView : 'posts';
  const loadPosts = useCallback(
    (cursor?: string) => fetchBlueskyFeedPosts(selectedUri ?? '', cursor),
    [selectedUri],
  );
  const loadMembers = useCallback(async (cursor?: string) => {
    const page = await fetchBlueskyListMembers(selectedUri ?? '', cursor);
    return { items: page.actors, cursor: page.cursor };
  }, [selectedUri]);

  useEffect(() => {
    if (state.kind !== 'ready') return;
    const fallbackUri = fallbackFeedUriOf(state.feeds, requestedUri);
    if (fallbackUri === undefined) return;
    replaceScreenUrl(`${window.location.pathname}${withFeedUri(window.location.search, fallbackUri)}`);
    setRequestedUri(fallbackUri);
  }, [state, requestedUri]);

  const openUri = (uri: string) => {
    if (uri === selectedUri) return;
    pushScreenUrl(`${window.location.pathname}${withFeedView(withFeedUri(window.location.search, uri), 'posts')}`);
    setRequestedUri(uri);
    setRequestedView('posts');
  };

  const handleSelectView = (next: BlueskyFeedView) => {
    if (next === view) return;
    pushScreenUrl(`${window.location.pathname}${withFeedView(window.location.search, next)}`);
    setRequestedView(next);
  };

  const openResolvedUri = (uri: string) => {
    if (navigation.isShown()) openUri(uri);
  };

  const urlForm = <FeedUrlForm onResolved={openResolvedUri} />;

  if (state.kind === 'loading') {
    return (
      <>
        {urlForm}
        <Loading />
      </>
    );
  }
  if (state.kind === 'error') {
    return (
      <>
        {urlForm}
        <LoadFailure message={state.message} onRetry={() => void loadFeeds(false)} />
      </>
    );
  }
  if (selected === undefined && !isUnsavedPending) {
    return (
      <>
        {urlForm}
        <EmptyText>Bluesky のアプリで保存したフィードとリストが、ここに表示されます</EmptyText>
      </>
    );
  }
  return (
    <>
      {urlForm}
      <TabList
        idPrefix='feeds'
        label='フィード'
        tabs={shownFeeds.map((feed) => ({
          id: feed.uri,
          label: (
            <FeedTabLabel
              feed={feed}
              unsaved={feed.uri === loadedUnsavedUri && !savedFeeds.some(({ uri }) => uri === feed.uri)}
            />
          ),
        }))}
        selected={selectedUri ?? ''}
        onSelect={openUri}
      />
      {selected === undefined
        ? unsavedError?.uri === unsavedUri
          ? <LoadFailure message={unsavedError?.message} onRetry={() => setUnsavedAttempt((count) => count + 1)} />
          : <Loading />
        : (
          <>
            {selected.kind === 'list' && <FeedViewSwitch view={view} onSelect={handleSelectView} />}
            {view === 'members'
              ? (
                <PagedList
                  key={selected.uri}
                  saveAs={`feeds:members:${selected.uri}`}
                  load={loadMembers}
                  keyOf={actorKey}
                  failureMessage={blueskyListMembersFailureMessage}
                  changeItems={PostChange.applyToBlueskyActors}
                  emptyMessage='このリストにはまだメンバーがいません'
                  renderItem={(actor: IoriBlueskyActorBody) => (
                    <BlueskyActorRow key={actor.did} actor={actor} href={blueskyActorPagePath(actor)} />
                  )}
                />
              )
              : (
                <BlueskyPostList
                  key={selected.uri}
                  saveAs={`feeds:posts:${selected.uri}`}
                  load={loadPosts}
                  emptyMessage={emptyPostsMessageOf(selected)}
                  failureMessage={selected.kind === 'list' ? listPostsFailureMessage : feedPostsFailureMessage}
                />
              )}
          </>
        )}
    </>
  );
};

export const BlueskyFeedsScreen = () => {
  useListShortcuts('posts');
  const { status, loadFailed } = useBlueskyStatus('feeds:blueskyStatus');
  const isPending = status === undefined && !loadFailed;

  return (
    <section class='mb-8'>
      <PageHeader title='フィード' />
      <div class='mb-4 empty:hidden'>
        <BlueskyStatusNotice status={status} page='home' clientLoadFailed={loadFailed} />
      </div>
      {isPending
        ? null
        : status?.enabled === false
        ? <EmptyText>Bluesky の連携が無効です</EmptyText>
        : <FeedsContent />}
    </section>
  );
};
