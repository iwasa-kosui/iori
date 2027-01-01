import type { Status } from '../../adaptor/mastodon/entities.ts';
import type {
  IoriBlueskyActorBody,
  IoriBlueskyTimelineItemBody,
} from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import {
  displayStatus,
  removeStatusesByAccountId,
  removeStatusesByPostId,
  updateStatusesByPostId,
  withRepostUndone,
} from '../api/status.ts';
import { withoutBlueskyActor } from './blueskyAuthorModeration.ts';

type BlueskyItems = readonly IoriBlueskyTimelineItemBody[];

/** followUri は、フォローを変えた後だけ分かる */
export type BlueskyActor = IoriBlueskyActorBody & Readonly<{ followUri?: string | null }>;

type HiddenBy = 'mute' | 'block';

export type AccountRelation = Readonly<{ isFollowing: boolean; isMuted: boolean; isBlocked: boolean }>;

export type BlueskyRelation = Readonly<{ followUri: string | null; muted: boolean; blockUri: string | null }>;

export type PostChange =
  | Readonly<{ kind: 'statusUpdated'; postId: string; update: (status: Status) => Status }>
  | Readonly<{ kind: 'statusRemoved'; postId: string }>
  | Readonly<{ kind: 'repostUndone'; original: Status }>
  | Readonly<{ kind: 'repostMade'; postId: string }>
  | Readonly<{ kind: 'accountHidden' | 'accountShown'; accountId: string; by: HiddenBy }>
  | Readonly<{ kind: 'blueskyUpdated'; update: (items: BlueskyItems) => BlueskyItems }>
  | Readonly<{ kind: 'blueskyActorHidden' | 'blueskyActorShown'; did: string; by: HiddenBy }>
  | Readonly<{ kind: 'accountRelationChanged'; accountId: string; relation: Partial<AccountRelation> }>
  | Readonly<{ kind: 'blueskyRelationChanged'; did: string; relation: Partial<BlueskyRelation> }>;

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
    case 'accountRelationChanged':
    case 'blueskyRelationChanged':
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

const changedBlueskyActors = (
  actors: readonly BlueskyActor[],
  change: PostChange,
): readonly BlueskyActor[] => {
  if (change.kind !== 'blueskyRelationChanged' || change.relation.followUri === undefined) return actors;
  const { followUri } = change.relation;
  const followedByMe = followUri !== null;
  return actors.map((actor) =>
    actor.did !== change.did || (actor.followedByMe === followedByMe && (actor.followUri ?? null) === followUri)
      ? actor
      : { ...actor, followedByMe, followUri }
  );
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
  applyToBlueskyActors: (
    actors: readonly BlueskyActor[],
    change: PostChange,
  ): readonly BlueskyActor[] => unlessSame(actors, changedBlueskyActors(actors, change)),
  isUndoneBy,
} as const;
