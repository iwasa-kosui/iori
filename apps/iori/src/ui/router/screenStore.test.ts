import { describe, expect, it } from 'vitest';

import type { Status } from '../../adaptor/mastodon/entities.ts';
import { PostChange } from '../hooks/postChange.ts';
import { createScreenStore, savedKind, screenViewerOf } from './screenStore.ts';

const MINUTE = 60_000;

const statusesKind = savedKind<readonly Status[]>({
  countOf: (statuses) => statuses.length,
  withPostChange: (statuses, change) => PostChange.applyToStatuses(statuses, change),
});

const statusesOf = (count: number, prefix = 'p'): readonly Status[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}`, reblog: null, favourited: false }) as Status);

const setup = () => {
  let now = 1_000_000;
  let viewer: string | undefined = 'user-1';
  const store = createScreenStore(() => now, () => viewer);
  const owner = Symbol('screen');
  const entry = (screenKey: string, value: readonly Status[], by = owner) => ({
    screenKey,
    name: 'list',
    owner: by,
    value,
    kind: statusesKind,
  });
  return {
    store,
    owner,
    entry,
    save: (screenKey: string, value: readonly Status[]) => store.save(entry(screenKey, value), store.epoch()),
    read: (screenKey: string) => store.read<readonly Status[]>(screenKey, 'list')?.value,
    wait: (ms: number) => {
      now += ms;
    },
    signInAs: (next: string | undefined) => {
      viewer = next;
    },
  };
};

describe('screenStore の上限と期限', () => {
  it('30画面を超えたら、古い画面から捨てる', () => {
    const { save, read, wait } = setup();
    for (let index = 0; index < 31; index++) {
      save(`/screen-${index}`, statusesOf(1));
      wait(1);
    }

    expect(read('/screen-0')).toBeUndefined();
    expect(read('/screen-1')).toHaveLength(1);
    expect(read('/screen-12')).toHaveLength(1);
  });

  it('開き直した画面は、新しい画面として数える', () => {
    const { save, read } = setup();
    for (let index = 0; index < 30; index++) save(`/screen-${index}`, statusesOf(1));
    save('/screen-0', statusesOf(2));
    save('/another', statusesOf(1));

    expect(read('/screen-0')).toHaveLength(2);
    expect(read('/screen-1')).toBeUndefined();
  });

  it('合計が2,000件を超えたら、収まるまで古い画面を捨てる', () => {
    const { save, read } = setup();
    for (let index = 0; index < 7; index++) save(`/screen-${index}`, statusesOf(300));

    expect(read('/screen-0')).toBeUndefined();
    expect(read('/screen-1')).toHaveLength(300);
  });

  it('1画面で300件を超える一覧は残さず、その画面のほかの値は残す', () => {
    const { store, owner, save, read } = setup();
    store.save({ screenKey: '/', name: 'draft', owner, value: '下書き', kind: savedKind<string>() }, store.epoch());
    save('/', statusesOf(301));

    expect(read('/')).toBeUndefined();
    expect(store.read('/', 'draft')).toEqual({ value: '下書き' });
  });

  it('上限を広げた一覧は、300件を超えても残す', () => {
    const { store, entry, read } = setup();
    const kind = savedKind<readonly Status[]>({ ...statusesKind, maxItems: 500 });
    store.save({ ...entry('/', statusesOf(500)), kind }, store.epoch());
    store.save({ ...entry('/likes', statusesOf(501)), kind }, store.epoch());

    expect(read('/')).toHaveLength(500);
    expect(read('/likes')).toBeUndefined();
  });

  it('離れてから30分を過ぎた画面は出さない', () => {
    const { save, read, wait } = setup();
    save('/', statusesOf(1));
    wait(30 * MINUTE - 1);
    expect(read('/')).toHaveLength(1);

    wait(1);

    expect(read('/')).toBeUndefined();
  });
});

describe('screenStore の利用者の分離と破棄', () => {
  it('ほかの利用者が残した画面は読めない', () => {
    const { save, read, signInAs } = setup();
    save('/', statusesOf(1));

    signInAs('user-2');

    expect(read('/')).toBeUndefined();
  });

  it('未ログインでは残さない', () => {
    const { save, read, signInAs } = setup();
    signInAs(undefined);
    save('/', statusesOf(1));

    signInAs('user-1');

    expect(read('/')).toBeUndefined();
  });

  it('破棄した後は、破棄する前から表示していた画面が離れても残さない', () => {
    const { store, entry, read, save } = setup();
    const before = store.epoch();
    save('/', statusesOf(1));

    store.clear();
    store.save(entry('/', statusesOf(1)), before);
    store.saveLate(entry('/', statusesOf(1)), before);

    expect(read('/')).toBeUndefined();
  });
});

describe('screenStore の離れた後の書き換え', () => {
  it('表示の期限を延ばさない', () => {
    const { store, entry, save, read, wait } = setup();
    save('/', statusesOf(1));
    wait(20 * MINUTE);

    store.saveLate(entry('/', statusesOf(2)), store.epoch());
    expect(read('/')).toHaveLength(2);
    wait(10 * MINUTE);

    expect(read('/')).toBeUndefined();
  });

  it('同じ画面を開き直して離れた後は、前の画面に遅れて届いた応答で上書きしない', () => {
    const { store, entry, save, read } = setup();
    save('/', statusesOf(1));
    store.save(entry('/', statusesOf(5), Symbol('reopened')), store.epoch());

    store.saveLate(entry('/', statusesOf(2)), store.epoch());

    expect(read('/')).toHaveLength(5);
  });
});

describe('screenStore への投稿の変更', () => {
  it('保存しているすべての画面と、表示中の画面に伝える', () => {
    const { store, save, read } = setup();
    const heard: PostChange[] = [];
    save('/', statusesOf(3));
    save('/likes', statusesOf(2));
    const unsubscribe = store.subscribe((change) => heard.push(change));
    const change: PostChange = {
      kind: 'statusUpdated',
      postId: 'p1',
      update: (status) => ({ ...status, favourited: true }),
    };

    store.changePosts(change);
    unsubscribe();
    store.changePosts({ kind: 'statusRemoved', postId: 'p0' });

    expect(read('/')?.map(({ id, favourited }) => [id, favourited])).toEqual([['p1', true], ['p2', false]]);
    expect(read('/likes')?.map(({ id, favourited }) => [id, favourited])).toEqual([['p1', true]]);
    expect(heard).toEqual([change]);
  });
});

describe('残す内容の持ち主', () => {
  it.each([
    ['ログイン中は利用者ごとに残す', 'user-1', 'true', 'user-1'],
    ['未ログインでも残す', '', 'false', 'signedOut'],
    ['利用者が分からなければ残さない', '', 'true', undefined],
    ['文書に印が無ければ残さない', undefined, undefined, undefined],
  ])('%s', (_, userId, isLoggedIn, expected) => {
    expect(screenViewerOf(userId, isLoggedIn)).toBe(expected);
  });
});
