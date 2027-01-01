import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { blueskyItem } from '../../testing/screenApi.ts';
import { PostChange } from './postChange.ts';

const status = (id: string, accountId = 'me', reblog: Status | null = null) =>
  ({ id, account: { id: accountId }, reblog, reblogged: reblog !== null }) as Status;

describe('PostChange', () => {
  it('関係のない投稿への操作では同じ配列を返し、画面を描き直させない', () => {
    const statuses = [status('p1'), status('p2')];
    const items = [blueskyItem];

    expect(PostChange.applyToStatuses(statuses, { kind: 'statusRemoved', postId: 'p9' })).toBe(statuses);
    expect(PostChange.applyToBlueskyItems(items, { kind: 'blueskyActorHidden', did: 'did:plc:other', by: 'mute' }))
      .toBe(items);
    expect(PostChange.applyToBlueskyItems(items, { kind: 'statusRemoved', postId: 'p1' })).toBe(items);
  });

  it('ほかの画面でリポストを取り消したら、ホームから自分のリポストの行を外す', () => {
    const original = status('p1', 'author');
    const home = [status('r1', 'me', original), original];

    const next = PostChange.applyToStatuses(home, { kind: 'repostUndone', original }, 'me');

    expect(next.map(({ id }) => id)).toEqual(['p1']);
  });

  it('ブロックした人の投稿と、その人の投稿のリポストを外す', () => {
    const statuses = [status('p1', 'blocked'), status('r1', 'me', status('p2', 'blocked')), status('p3')];

    const next = PostChange.applyToStatuses(statuses, { kind: 'accountHidden', accountId: 'blocked', by: 'block' });

    expect(next.map(({ id }) => id)).toEqual(['p3']);
  });

  it('Bluesky のフォローの操作は、その人の項目だけを変え、ほかの操作では同じ配列を返す', () => {
    const actorOf = (did: string, followedByMe: boolean) => ({
      did,
      handle: did,
      displayName: null,
      avatar: null,
      description: null,
      followedByMe,
    });
    const actors = [actorOf('did:plc:a', false), actorOf('did:plc:b', false)];
    const change = (relation: { followUri?: string | null; muted?: boolean }) =>
      PostChange.applyToBlueskyActors(actors, { kind: 'blueskyRelationChanged', did: 'did:plc:b', relation });

    expect(change({ followUri: 'at://me/follow/1' }).map(({ followedByMe }) => followedByMe)).toEqual([false, true]);
    expect(change({ followUri: null })).toBe(actors);
    expect(change({ muted: true })).toBe(actors);
  });
});
