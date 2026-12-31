import type { Account, Status } from '../../adaptor/mastodon/entities.ts';
import type { Page } from '../api/mastodonClient.ts';
import { savedKind } from '../router/screenStore.ts';
import { PostChange } from './postChange.ts';
import { type ListPage, RefreshedList } from './refreshedList.ts';

type Profile = Readonly<{ account: Account; posts: RefreshedList<Status> }>;

const statusKey = (status: Status): string => status.id;

const pageOf = ({ items, nextMaxId }: Page<Status>): ListPage<Status> => ({ items, cursor: nextMaxId });

const mapPosts = <T extends Profile>(
  profile: T,
  change: (posts: RefreshedList<Status>) => RefreshedList<Status>,
): T => {
  const posts = change(profile.posts);
  return posts === profile.posts ? profile : { ...profile, posts };
};

/** プロフィールの画面に出す投稿の一覧 */
export const ProfilePosts = {
  of: (page: Page<Status>): RefreshedList<Status> => RefreshedList.of(pageOf(page)),
  /** 前に出していた一覧があれば、読んでいる位置より上に投稿を足さない */
  refresh: <T extends Profile>(shown: T | null, latest: T, isAtTop: boolean): T =>
    shown === null
      ? latest
      : { ...latest, posts: RefreshedList.refresh(shown.posts, latest.posts, statusKey, isAtTop) },
  append: <T extends Profile>(profile: T, page: Page<Status>, maxId: string): T =>
    mapPosts(profile, (posts) => RefreshedList.append(posts, pageOf(page), maxId, statusKey)),
  /** 最後まで読んだ後に古い投稿が増えたとき、続きから読み込めるようにする */
  resumeFromEnd: <T extends Profile>(profile: T): T =>
    mapPosts(profile, (posts) => ({ ...posts, cursor: posts.cursor ?? posts.items.at(-1)?.id })),
  newPosts: (profile: Profile): readonly Status[] => RefreshedList.newItems(profile.posts, statusKey),
  showHeld: <T extends Profile>(profile: T): T =>
    mapPosts(profile, (posts) => RefreshedList.showHeld(posts, statusKey)),
  /** ミュートやブロックをした相手のプロフィールには、その相手の投稿を残す */
  changePosts: <T extends Profile>(profile: T, change: PostChange): T =>
    change.kind === 'accountHidden' && change.accountId === profile.account.id
      ? profile
      : mapPosts(
        profile,
        (posts) => RefreshedList.mapItems(posts, (statuses) => PostChange.applyToStatuses(statuses, change)),
      ),
} as const;

export const savedProfileKind = <T extends Profile>(changeProfile: (profile: T, change: PostChange) => T) =>
  savedKind<T | null>({
    scope: 'path',
    countOf: (profile) => profile?.posts.items.length ?? 0,
    toSaved: (profile) => profile ?? undefined,
    withPostChange: (profile, change) => profile === null ? null : changeProfile(profile, change),
  });
