import { afterEach, describe, expect, it } from 'vitest';

import { ActorId } from '../../../domain/actor/actorId.ts';
import { Instant } from '../../../domain/instant/instant.ts';
import { Post } from '../../../domain/post/post.ts';
import { PostId } from '../../../domain/post/postId.ts';
import { createD1PostDeletedStore } from '../post/postDeletedStore.ts';
import { createSqliteD1Fixture } from './sqliteFixture.ts';

const POST = '11111111-1111-4111-8111-111111111111';
const OTHER_POST = '22222222-2222-4222-8222-222222222222';
const ACTOR = '33333333-3333-4333-8333-333333333333';

const fixtures: Array<ReturnType<typeof createSqliteD1Fixture>> = [];
afterEach(() => {
  for (const { sqlite } of fixtures.splice(0)) sqlite.close();
});

describe('createD1PostDeletedStore', () => {
  it('いいね、リポスト、絵文字リアクションが付いた投稿を消し、ほかの投稿の反応は残す', async () => {
    const fixture = createSqliteD1Fixture();
    fixtures.push(fixture);
    const { sqlite, db } = fixture;
    sqlite.exec(`
      INSERT INTO users(userId,username) VALUES ('user-1','kosui');
      INSERT INTO actors(actorId,uri,inboxUrl,type) VALUES
        ('${ACTOR}','https://iori.test/users/kosui','https://iori.test/users/kosui/inbox','local');
    `);
    for (const postId of [POST, OTHER_POST]) {
      sqlite.exec(`
        INSERT INTO posts(postId,actorId,content,createdAt,type) VALUES ('${postId}','${ACTOR}','hi',1,'local');
        INSERT INTO local_posts(postId,userId,visibility,createdAt) VALUES ('${postId}','user-1','public',1);
        INSERT INTO reposts(repostId,actorId,postId,createdAt) VALUES ('repost-${postId}','${ACTOR}','${postId}',1);
        INSERT INTO emoji_reacts(emojiReactId,actorId,postId,emoji,createdAt)
          VALUES ('react-${postId}','${ACTOR}','${postId}','🎉',1);
        INSERT INTO likes(likeId,actorId,postId,type,createdAt) VALUES ('like-${postId}','${ACTOR}','${postId}','remote',1);
        INSERT INTO remote_likes(likeId,likeActivityUri) VALUES ('like-${postId}','https://remote.example/${postId}');
      `);
    }

    await createD1PostDeletedStore(db).store(
      Post.deletePost(Instant.now())(PostId.orThrow(POST), {
        type: 'local',
        actorId: ActorId.orThrow(ACTOR),
        visibility: 'public',
      }),
    );

    for (const table of ['posts', 'local_posts', 'likes', 'reposts', 'emoji_reacts']) {
      expect(sqlite.prepare(`SELECT postId FROM ${table}`).all(), table).toEqual([{ postId: OTHER_POST }]);
    }
    expect(sqlite.prepare('SELECT likeId FROM remote_likes').all()).toEqual([{ likeId: `like-${OTHER_POST}` }]);
  });
});
