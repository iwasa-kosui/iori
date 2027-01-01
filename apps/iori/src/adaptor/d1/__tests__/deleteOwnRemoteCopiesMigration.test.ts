import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';

const migrationsDir = new URL('../../../../drizzle-d1/', import.meta.url);
const migrationFiles = readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
const targetIndex = migrationFiles.findIndex((name) => name.includes('delete_own_remote_copies'));

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

const migrate = (sqlite: DatabaseSync, files: readonly string[]) => {
  for (const file of files) sqlite.exec(readFileSync(new URL(file, migrationsDir), 'utf8'));
};

const KOSUI = 'https://iori.test/users/kosui';
const ALICE = 'https://remote.example/users/alice';

const seed = (sqlite: DatabaseSync) => {
  const run = (sql: string, ...params: Array<string | number | null>) => sqlite.prepare(sql).run(...params);
  run('INSERT INTO users(userId,username) VALUES (?,?)', 'user-1', 'kosui');
  for (const [id, uri, type] of [['kosui', KOSUI, 'local'], ['alice', ALICE, 'remote']] as const) {
    run('INSERT INTO actors(actorId,uri,inboxUrl,type) VALUES (?,?,?,?)', id, uri, `${uri}/inbox`, type);
  }
  run('INSERT INTO local_actors(actorId,userId) VALUES (?,?)', 'kosui', 'user-1');

  const addPost = (postId: string, actorId: string, type: 'local' | 'remote') =>
    run(
      'INSERT INTO posts(postId,actorId,content,createdAt,type) VALUES (?,?,?,?,?)',
      postId,
      actorId,
      postId,
      1_000,
      type,
    );
  addPost('original', 'kosui', 'local');
  run(
    'INSERT INTO local_posts(postId,userId,visibility,createdAt) VALUES (?,?,?,?)',
    'original',
    'user-1',
    'public',
    1_000,
  );
  for (
    const [postId, actorId, uri] of [
      ['copy', 'kosui', `${KOSUI}/posts/original`],
      ['copy-of-deleted', 'kosui', `${KOSUI}/posts/deleted`],
      ['article', 'kosui', `${KOSUI}/articles/1`],
      ['remote', 'alice', `${ALICE}/posts/1`],
    ] as const
  ) {
    addPost(postId, actorId, 'remote');
    run('INSERT INTO remote_posts(postId,uri) VALUES (?,?)', postId, uri);
  }

  for (const postId of ['original', 'copy', 'remote']) {
    run(
      'INSERT INTO likes(likeId,actorId,postId,type,createdAt) VALUES (?,?,?,?,?)',
      `like-${postId}`,
      'kosui',
      postId,
      'local',
      1_000,
    );
    run('INSERT INTO local_likes(likeId) VALUES (?)', `like-${postId}`);
    run(
      'INSERT INTO bookmarks(bookmarkId,actorId,postId,createdAt) VALUES (?,?,?,?)',
      `bookmark-${postId}`,
      'kosui',
      postId,
      1_000,
    );
    run(
      'INSERT INTO reposts(repostId,actorId,postId,createdAt) VALUES (?,?,?,?)',
      `repost-${postId}`,
      'alice',
      postId,
      1_000,
    );
    run(
      'INSERT INTO emoji_reacts(emojiReactId,actorId,postId,emoji,createdAt) VALUES (?,?,?,?,?)',
      `react-${postId}`,
      'alice',
      postId,
      '🎉',
      1_000,
    );
    run(
      'INSERT INTO timeline_items(timelineItemId,type,actorId,postId,createdAt) VALUES (?,?,?,?,?)',
      `timeline-${postId}`,
      'post',
      'kosui',
      postId,
      1_000,
    );
    run(
      'INSERT INTO post_images(imageId,postId,url,createdAt) VALUES (?,?,?,?)',
      `image-${postId}`,
      postId,
      'u',
      1_000,
    );
    run(
      'INSERT INTO notifications(notificationId,recipientUserId,type,isRead,createdAt) VALUES (?,?,?,?,?)',
      `notification-${postId}`,
      'user-1',
      'mention',
      0,
      1_000,
    );
    run(
      'INSERT INTO notification_mentions(notificationId,recipientUserId,mentionerActorId,mentionPostId) VALUES (?,?,?,?)',
      `notification-${postId}`,
      'user-1',
      'alice',
      postId,
    );
  }
};

const setupAfterMigration = () => {
  const sqlite = new DatabaseSync(':memory:');
  databases.push(sqlite);
  migrate(sqlite, migrationFiles.slice(0, targetIndex));
  sqlite.exec('PRAGMA foreign_keys=ON');
  seed(sqlite);
  migrate(sqlite, migrationFiles.slice(targetIndex, targetIndex + 1));
  return sqlite;
};

const column = (sqlite: DatabaseSync, sql: string) =>
  sqlite.prepare(sql).all().map((row) => Object.values(row as object)[0]);

describe('delete_own_remote_copies migration', () => {
  it('自サーバーの投稿の複製だけを消し、元の投稿、記事、他サーバーの投稿を残す', () => {
    const sqlite = setupAfterMigration();

    expect(column(sqlite, 'SELECT postId FROM posts ORDER BY postId')).toEqual(['article', 'original', 'remote']);
    expect(column(sqlite, 'SELECT postId FROM local_posts')).toEqual(['original']);
    expect(column(sqlite, 'SELECT postId FROM remote_posts ORDER BY postId')).toEqual(['article', 'remote']);
  });

  it('複製に紐づく行だけを消す', () => {
    const sqlite = setupAfterMigration();

    for (const table of ['likes', 'bookmarks', 'reposts', 'emoji_reacts', 'timeline_items', 'post_images']) {
      expect(column(sqlite, `SELECT postId FROM ${table} ORDER BY postId`), table).toEqual(['original', 'remote']);
    }
    expect(column(sqlite, 'SELECT likeId FROM local_likes ORDER BY likeId')).toEqual(['like-original', 'like-remote']);
    expect(column(sqlite, 'SELECT mentionPostId FROM notification_mentions ORDER BY mentionPostId'))
      .toEqual(['original', 'remote']);
    expect(column(sqlite, 'SELECT notificationId FROM notifications ORDER BY notificationId'))
      .toEqual(['notification-original', 'notification-remote']);
  });

  it('投稿を全件走査しない', () => {
    const sqlite = setupAfterMigration();
    const statements = readFileSync(new URL(migrationFiles[targetIndex]!, migrationsDir), 'utf8')
      .replace(/^--.*\n/gm, '')
      .split('--> statement-breakpoint');

    for (const statement of statements) {
      const plan = sqlite.prepare(`EXPLAIN QUERY PLAN ${statement}`).all().map((row) => row['detail']);
      expect(plan, statement).not.toContainEqual(expect.stringMatching(/^SCAN (posts|remote_posts)\b/));
    }
  });
});
