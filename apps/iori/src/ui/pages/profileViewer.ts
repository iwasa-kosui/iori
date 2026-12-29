/** プロフィールを見ている人。出すボタンをこの区分で決める */
export type ProfileViewer =
  | Readonly<{ kind: 'guest' }>
  | Readonly<{ kind: 'self' }>
  | Readonly<{ kind: 'other'; following: boolean }>
  | Readonly<{ kind: 'unknown' }>;

export const ProfileViewer = {
  guest: { kind: 'guest' },
  unknown: { kind: 'unknown' },
  signedIn: (
    meId: string,
    accountId: string,
    relationship: Readonly<{ isLoggedIn: boolean; isFollowing: boolean }>,
  ): ProfileViewer =>
    meId === accountId
      ? { kind: 'self' }
      : relationship.isLoggedIn
      ? { kind: 'other', following: relationship.isFollowing }
      : { kind: 'guest' },
  following: (viewer: ProfileViewer, following: boolean): ProfileViewer =>
    viewer.kind === 'other' ? { kind: 'other', following } : viewer,
} as const;
