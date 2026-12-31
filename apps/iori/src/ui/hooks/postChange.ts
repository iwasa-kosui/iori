import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  displayStatus,
  removeStatusesByAccountId,
  removeStatusesByPostId,
  updateStatusesByPostId,
  withRepostUndone,
} from '../api/status.ts';
import { withoutBlueskyActor } from './blueskyAuthorModeration.ts';

type BlueskyItems = readonly IoriBlueskyTimelineItemBody[];

type HiddenBy = 'mute' | 'block';

export type PostChange =
  | Readonly<{ kind: 'statusUpdated'; postId: string; update: (status: Status) => Status }>
  | Readonly<{ kind: 'statusRemoved'; postId: string }>
  | Readonly<{ kind: 'repostUndone'; original: Status }>
  | Readonly<{ kind: 'repostMade'; postId: string }>
  | Readonly<{ kind: 'accountHidden' | 'accountShown'; accountId: string; by: HiddenBy }>
  | Readonly<{ kind: 'blueskyUpdated'; update: (items: BlueskyItems) => BlueskyItems }>
  | Readonly<{ kind: 'blueskyActorHidden' | 'blueskyActorShown'; did: string; by: HiddenBy }>;

const unlessSame = <T>(before: readonly T[], after: readonly T[]): readonly T[] =>
  before.length === after.length && before.every((item, index) => item === after[index]) ? before : after;

const changedStatuses = (
  statuses: readonly Status[],
  change: PostChange,
  viewerAccountId: string | undefined,
): readonly Status[] => {
  switch (change.kind) {
    case 'statusUpdated':
      return updateStatusesByPostId(statuses, change.postId, change.update);
    case 'statusRemoved':
      return removeStatusesByPostId(statuses, change.postId);
    case 'repostUndone':
      return statuses.some((status) => displayStatus(status).id === change.original.id)
        ? withRepostUndone(statuses, viewerAccountId, change.original)
        : statuses;
    case 'accountHidden':
      return removeStatusesByAccountId(statuses, change.accountId);
    case 'repostMade':
    case 'accountShown':
    case 'blueskyUpdated':
    case 'blueskyActorHidden':
    case 'blueskyActorShown':
      return statuses;
  }
};

const changedBlueskyItems = (items: BlueskyItems, change: PostChange): BlueskyItems => {
  switch (change.kind) {
    case 'blueskyUpdated':
      return change.update(items);
    case 'blueskyActorHidden':
      return withoutBlueskyActor(items, change.did);
    default:
      return items;
  }
};

const isUndoneBy = (change: PostChange, later: PostChange): boolean => {
  switch (later.kind) {
    case 'repostMade':
      return change.kind === 'repostUndone' && change.original.id === later.postId;
    case 'accountShown':
      return change.kind === 'accountHidden' && change.accountId === later.accountId && change.by === later.by;
    case 'blueskyActorShown':
      return change.kind === 'blueskyActorHidden' && change.did === later.did && change.by === later.by;
    default:
      return false;
  }
};

/** 変わる投稿が無ければ、同じ配列を返す。関係のない画面を描き直さないために使う */
export const PostChange = {
  applyToStatuses: (statuses: readonly Status[], change: PostChange, viewerAccountId?: string): readonly Status[] =>
    unlessSame(statuses, changedStatuses(statuses, change, viewerAccountId)),
  applyToBlueskyItems: (items: BlueskyItems, change: PostChange): BlueskyItems =>
    unlessSame(items, changedBlueskyItems(items, change)),
  isUndoneBy,
} as const;
