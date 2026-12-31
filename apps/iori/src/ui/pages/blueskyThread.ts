import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import type { BlueskyPostThread } from '../api/mastodonClient.ts';
import type { BlueskyItemsUpdater } from '../hooks/optimisticBlueskyLike.ts';
import { PostChange } from '../hooks/postChange.ts';

type Items = readonly IoriBlueskyTimelineItemBody[];
type ThreadNode = BlueskyPostThread['ancestors'][number];
type ItemsUpdater = Parameters<BlueskyItemsUpdater>[0];

const itemsOfNode = (node: ThreadNode): Items => node.kind === 'post' ? [node.item] : [];

export const threadItems = (thread: BlueskyPostThread): Items => [
  ...thread.ancestors.flatMap(itemsOfNode),
  thread.post,
  ...thread.replies.flatMap(({ node }) => itemsOfNode(node)),
];

export const updateThreadItems = <T extends BlueskyPostThread>(thread: T, updater: ItemsUpdater): T => {
  const current = threadItems(thread);
  const next = updater(current);
  if (next === current || next.length !== current.length) return thread;
  let index = 0;
  const take = (): IoriBlueskyTimelineItemBody => next[index++]!;
  const mapNode = (node: ThreadNode): ThreadNode => node.kind === 'post' ? { kind: 'post', item: take() } : node;
  const ancestors = thread.ancestors.map(mapNode);
  const post = take();
  const replies = thread.replies.map(({ depth, node }) => ({ depth, node: mapNode(node) }));
  return { ...thread, ancestors, post, replies };
};

/** hasContext は、前後の返信を取得したか。一覧にあった投稿だけを先に出している間は false */
export type ShownBlueskyThread = BlueskyPostThread & Readonly<{ hasContext: boolean }>;

export const ShownBlueskyThread = {
  ofPost: (post: IoriBlueskyTimelineItemBody): ShownBlueskyThread => ({
    ancestors: [],
    post,
    replies: [],
    hasContext: false,
  }),
  loaded: (thread: BlueskyPostThread): ShownBlueskyThread => ({ ...thread, hasContext: true }),
  /** ミュートやブロックをしても、開いているスレッドの投稿は残す */
  changePosts: (thread: ShownBlueskyThread, change: PostChange): ShownBlueskyThread =>
    updateThreadItems(thread, (items) => PostChange.applyToBlueskyItems(items, change)),
} as const;
