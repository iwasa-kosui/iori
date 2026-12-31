import type {
  IoriBlueskyActorBody,
  IoriBlueskyTimelineItemBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import { searchBlueskyActors, searchBlueskyPosts } from '../api/mastodonClient.ts';
import { PostChange } from '../hooks/postChange.ts';
import { useBlueskyQuoteDialog } from '../hooks/useBlueskyQuoteDialog.ts';
import {
  type BlueskySearchPage,
  type BlueskySearchView,
  savedSearchKind,
  useBlueskySearch,
} from '../hooks/useBlueskySearch.ts';
import { useBlueskyUriActions } from '../hooks/useBlueskyUriActions.ts';
import { blueskySearchErrorMessage } from '../pages/searchSource.ts';
import { BlueskyActorRow } from './BlueskyActorRow.tsx';
import { blueskyItemActionProps, type BlueskyPostActions } from './blueskyPostActions.ts';
import { BlueskyQuoteModal, BlueskyReplyModal } from './BlueskyReplyModal.tsx';
import { BlueskyReportPostModal } from './BlueskyReportPostModal.tsx';
import { BlueskyTimelineItemView } from './BlueskyTimelineItemView.tsx';
import { EmptyText, Loading } from './Notice.tsx';
import { listCardClass, secondaryButtonClass } from './styles.ts';

type Submitted = Readonly<{ q: string; seq: number }>;

const fetchPostsPage = async (
  q: string,
  cursor: string | undefined,
): Promise<BlueskySearchPage<IoriBlueskyTimelineItemBody>> => await searchBlueskyPosts(q, cursor);

const fetchActorsPage = async (
  q: string,
  cursor: string | undefined,
): Promise<BlueskySearchPage<IoriBlueskyActorBody>> => {
  const page = await searchBlueskyActors(q, cursor);
  return { items: page.actors, cursor: page.cursor };
};

const savedPostsKind = savedSearchKind<IoriBlueskyTimelineItemBody>(PostChange.applyToBlueskyItems);
const savedActorsKind = savedSearchKind<IoriBlueskyActorBody>(PostChange.applyToBlueskyActors);

const postKey = (item: IoriBlueskyTimelineItemBody): string => item.feedItemId;
const actorKey = (actor: IoriBlueskyActorBody): string => actor.did;

const BlueskySearchList = <T,>({ view: { state, retryLoadMore }, submitted, renderItem, listClass }: Readonly<{
  view: BlueskySearchView<T>;
  submitted: Submitted;
  renderItem: (item: T) => unknown;
  listClass?: string;
}>) => {
  if (submitted.q === '') {
    return submitted.seq === 0 ? null : <EmptyText>検索語を入力してください。</EmptyText>;
  }
  if (state.kind === 'error') {
    return <EmptyText>{blueskySearchErrorMessage(state.status, state.code)}</EmptyText>;
  }
  if (state.kind !== 'ready') return <Loading />;
  if (state.items.length === 0) {
    return <EmptyText>該当する結果はありません</EmptyText>;
  }
  return (
    <>
      <div class={listClass}>{state.items.map(renderItem)}</div>
      {state.loadMoreFailure !== undefined && (
        <div class='space-y-3 py-4 text-center'>
          <p class='text-muted'>
            {blueskySearchErrorMessage(state.loadMoreFailure.status, state.loadMoreFailure.code)}
          </p>
          <button type='button' class={secondaryButtonClass} disabled={state.isLoadingMore} onClick={retryLoadMore}>
            もう一度読み込む
          </button>
        </div>
      )}
    </>
  );
};

export const BlueskySearchPostItem = (
  { item, actions }: Readonly<{ item: IoriBlueskyTimelineItemBody; actions?: BlueskyPostActions }>,
) => <BlueskyTimelineItemView item={item} {...blueskyItemActionProps(actions)} />;

export const BlueskyPostSearchResults = ({ submitted }: Readonly<{ submitted: Submitted }>) => {
  const view = useBlueskySearch({
    saveAs: 'search:blueskyPosts',
    kind: savedPostsKind,
    query: submitted.q,
    seq: submitted.seq,
    fetchPage: fetchPostsPage,
    keyOf: postKey,
  });
  const { actions: uriActions, replyDialog, reportDialog, notice } = useBlueskyUriActions();
  const quoteDialog = useBlueskyQuoteDialog();
  const actions: BlueskyPostActions = { ...uriActions, onQuote: quoteDialog.open };
  return (
    <>
      <BlueskySearchList
        view={view}
        submitted={submitted}
        renderItem={(item) => <BlueskySearchPostItem key={item.feedItemId} item={item} actions={actions} />}
      />
      <BlueskyReplyModal dialog={replyDialog} />
      <BlueskyReportPostModal reportDialog={reportDialog} {...(notice === undefined ? {} : { notice })} />
      <BlueskyQuoteModal dialog={quoteDialog} />
    </>
  );
};

export const BlueskyActorSearchResults = ({ submitted }: Readonly<{ submitted: Submitted }>) => {
  const view = useBlueskySearch({
    saveAs: 'search:blueskyActors',
    kind: savedActorsKind,
    query: submitted.q,
    seq: submitted.seq,
    fetchPage: fetchActorsPage,
    keyOf: actorKey,
  });
  return (
    <BlueskySearchList
      view={view}
      submitted={submitted}
      listClass={listCardClass}
      renderItem={(actor) => <BlueskyActorRow key={actor.did} actor={actor} />}
    />
  );
};
