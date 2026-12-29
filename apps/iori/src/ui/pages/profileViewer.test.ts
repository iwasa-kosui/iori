import { describe, expect, it } from 'vitest';

import { ProfileViewer } from './profileViewer.ts';

describe('ProfileViewer.signedIn', () => {
  it('自分のページは self にする', () => {
    expect(ProfileViewer.signedIn('a1', 'a1', { isLoggedIn: true, isFollowing: false })).toEqual({ kind: 'self' });
  });

  it('他人のページはフォロー状態を持つ', () => {
    expect(ProfileViewer.signedIn('a1', 'a2', { isLoggedIn: true, isFollowing: true }))
      .toEqual({ kind: 'other', following: true });
  });

  it('セッションが切れていれば guest にする', () => {
    expect(ProfileViewer.signedIn('a1', 'a2', { isLoggedIn: false, isFollowing: false })).toEqual({ kind: 'guest' });
  });
});

describe('ProfileViewer.following', () => {
  it('他人のページだけフォロー状態を変える', () => {
    expect(ProfileViewer.following({ kind: 'other', following: false }, true))
      .toEqual({ kind: 'other', following: true });
    expect(ProfileViewer.following({ kind: 'self' }, true)).toEqual({ kind: 'self' });
  });
});
