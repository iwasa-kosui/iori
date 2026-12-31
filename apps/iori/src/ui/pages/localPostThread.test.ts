import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import type { StatusContext } from '../api/mastodonClient.ts';
import { resolveLocalPostThread, ShownThread, showsRemoteContextLoading } from './localPostThread.ts';

const post = (id: string) => ({ id, account: { id: `account-${id}` } }) as unknown as Status;

const apiError = (status: number, message: string) => Object.assign(new Error(message), { status });

const fulfilled = <T>(value: T): PromiseFulfilledResult<T> => ({ status: 'fulfilled', value });
const rejected = (reason: unknown): PromiseRejectedResult => ({ status: 'rejected', reason });

const context: StatusContext = { ancestors: [post('a1')], descendants: [post('d1'), post('d2')] };

describe('resolveLocalPostThread', () => {
  it('本体が 404 なら見つからないとする', () => {
    expect(resolveLocalPostThread(rejected(apiError(404, 'Record not found')), fulfilled(context))).toEqual({
      type: 'notFound',
    });
  });

  it('本体が JSON の error を持つ API エラーで失敗したら、その message をエラーとする', () => {
    expect(resolveLocalPostThread(rejected(apiError(500, 'Internal error')), fulfilled(context))).toEqual({
      type: 'error',
      message: 'Internal error',
    });
  });

  it('本体も context も成功したら、投稿とスレッドを返す', () => {
    expect(resolveLocalPostThread(fulfilled(post('p')), fulfilled(context))).toEqual({
      type: 'loaded',
      currentPost: post('p'),
      ancestors: context.ancestors,
      descendants: context.descendants,
      contextFailed: false,
    });
  });

  it('本体が成功して context が失敗したら、投稿だけを返してスレッドの失敗を示す', () => {
    expect(resolveLocalPostThread(fulfilled(post('p')), rejected(apiError(500, 'Internal error')))).toEqual({
      type: 'loaded',
      currentPost: post('p'),
      ancestors: [],
      descendants: [],
      contextFailed: true,
    });
  });
});

describe('showsRemoteContextLoading', () => {
  const statusOf = (acct: string, reblog: Status | null = null) =>
    ({ id: 'p', account: { acct }, reblog }) as unknown as Status;

  it('読み込み中で、表示中の投稿がリモートのときだけ表示する', () => {
    expect([
      showsRemoteContextLoading(true, statusOf('alice@remote.example')),
      showsRemoteContextLoading(true, statusOf('kosui')),
      showsRemoteContextLoading(false, statusOf('alice@remote.example')),
      showsRemoteContextLoading(true, null),
      showsRemoteContextLoading(true, statusOf('kosui', statusOf('alice@remote.example'))),
    ]).toEqual([true, false, false, false, true]);
  });
});

describe('ShownThread', () => {
  const thread: ShownThread = {
    currentPost: post('p'),
    ancestors: [post('a1'), post('a2')],
    descendants: [post('d1'), post('d2')],
    hasContext: true,
    hasRemoteContext: true,
  };
  const like = (postId: string) =>
    ShownThread.changePosts(thread, {
      kind: 'statusUpdated',
      postId,
      update: (status) => ({ ...status, favourited: true }),
    });

  it.each([['a2'], ['p'], ['d1']])('%s への操作は、その投稿だけを変える', (postId) => {
    const next = like(postId)!;
    const liked = [...next.ancestors, next.currentPost, ...next.descendants].filter(({ favourited }) => favourited);
    expect(liked.map(({ id }) => id)).toEqual([postId]);
  });

  it('関係の無い操作では、同じ値を返す', () => {
    expect(like('other')).toBe(thread);
  });

  it('開いている投稿が消えたら null にし、返信が消えたら返信だけを外す', () => {
    const remove = (postId: string) => ShownThread.changePosts(thread, { kind: 'statusRemoved', postId });
    expect(remove('p')).toBeNull();
    expect(remove('d1')?.descendants).toEqual([post('d2')]);
  });

  it('返信だけの取得に失敗したら、前に取得した返信を残す', () => {
    const loaded = { type: 'loaded', currentPost: post('p2'), ancestors: [], descendants: [] } as const;
    expect(ShownThread.loaded(thread, { ...loaded, contextFailed: true })).toEqual({
      ...thread,
      currentPost: post('p2'),
    });
    expect(ShownThread.loaded(null, { ...loaded, contextFailed: true })?.hasContext).toBe(false);
  });

  it('取得し直しても、相手のサーバーからの取り込みを終えたことを忘れない', () => {
    const loaded = {
      type: 'loaded',
      currentPost: post('p2'),
      ancestors: [],
      descendants: [],
      contextFailed: false,
    } as const;
    expect(ShownThread.loaded(null, loaded).hasRemoteContext).toBe(false);
    expect(ShownThread.loaded(thread, loaded).hasRemoteContext).toBe(true);
    expect(ShownThread.withContext(ShownThread.ofPost(post('p')), context)?.hasRemoteContext).toBe(false);
  });
});
