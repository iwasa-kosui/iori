import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';
import type { PostWithAuthor } from '../../domain/post/post.ts';
import { render, resetHooks } from '../../testing/hookHarness.ts';
import { deleteBlueskyPost } from '../api/mastodonClient.ts';
import { useBlueskyDeletePost } from '../hooks/useBlueskyDeletePost.ts';
import { postToStatus } from '../legacyConversion.ts';
import { confirmDialog } from './askConfirmation.tsx';
import { PostMenu, type PostMenuItem } from './PostMenu.tsx';
import { PostView } from './PostView.tsx';

vi.mock('hono/jsx', async (importOriginal) => ({
  ...await importOriginal<typeof import('hono/jsx')>(),
  ...(await import('../../testing/hookHarness.ts')).hookStubs,
}));
vi.mock('./askConfirmation.tsx', () => ({ confirmDialog: vi.fn() }));
vi.mock('../api/mastodonClient.ts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/mastodonClient.ts')>(),
  deleteBlueskyPost: vi.fn(async () => ({ viaCrosspost: false })),
}));

const status = postToStatus({
  type: 'local',
  postId: 'post-1',
  actorId: 'actor-1',
  userId: 'user-1',
  username: 'alice',
  content: '<p>本文です</p>',
  createdAt: Date.parse('2026-01-02T03:04:05.000Z'),
  liked: false,
  reposted: false,
  inReplyToUri: null,
  summary: null,
  sensitive: false,
  images: [],
  likeCount: 0,
  repostCount: 0,
  reactions: [],
  linkPreviews: [],
} as unknown as PostWithAuthor);

const findMenu = (node: unknown): readonly PostMenuItem[] | undefined => {
  if (Array.isArray(node)) return node.map(findMenu).find((found) => found !== undefined);
  if (typeof node !== 'object' || node === null || !('tag' in node)) return undefined;
  const { tag, props, children } = node as { tag: unknown; props: Record<string, unknown>; children: unknown };
  if (tag === PostMenu) return props.items as readonly PostMenuItem[];
  if (typeof tag === 'function') return findMenu(tag({ ...props, children }));
  return findMenu(children);
};

const selectDelete = async (onDelete: (postId: string) => void) => {
  const items = findMenu(
    render(() => PostView({ status, onDelete, currentAccountId: status.account.id, isLoggedIn: true })),
  );
  const item = items?.find((candidate) => candidate.key === 'delete');
  if (item?.kind !== 'action') throw new Error('削除の項目がありません');
  await item.onSelect();
};

describe('削除の確認', () => {
  beforeEach(() => {
    resetHooks();
    vi.clearAllMocks();
  });

  it.each([[true, 1], [false, 0]])('確認の結果が %s なら、投稿の削除を %i 回呼ぶ', async (confirmed, times) => {
    vi.mocked(confirmDialog).mockResolvedValue(confirmed);
    const onDelete = vi.fn();

    await selectDelete(onDelete);

    expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: '削除', tone: 'danger' }));
    expect(onDelete).toHaveBeenCalledTimes(times);
  });

  it.each([[true, 1], [false, 0]])('Bluesky も、確認の結果が %s なら %i 回だけ削除を送る', async (confirmed, times) => {
    vi.mocked(confirmDialog).mockResolvedValue(confirmed);
    const actions = render(() => useBlueskyDeletePost(() => {}));

    await actions.onDeletePost({ uri: 'at://a/1' } as IoriBlueskyTimelineItemBody);

    expect(deleteBlueskyPost).toHaveBeenCalledTimes(times);
  });
});
