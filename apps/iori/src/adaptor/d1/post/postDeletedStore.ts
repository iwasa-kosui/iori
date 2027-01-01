import { RA } from '@iwasa-kosui/result';
import { eq, inArray } from 'drizzle-orm';

import type { PostDeletedStore } from '../../../domain/post/post.ts';
import type { IoriD1Db } from '../client.ts';
import {
  directPostParticipantsTable,
  domainEventsTable,
  emojiReactsTable,
  likesTable,
  localLikesTable,
  localPostsTable,
  postImagesTable,
  postQuotesTable,
  postsTable,
  remoteLikesTable,
  remotePostPollsTable,
  remotePostPollVotesTable,
  remotePostRecipientsTable,
  remotePostsTable,
  repostsTable,
} from '../schema.ts';

export const createD1PostDeletedStore = (db: IoriD1Db): PostDeletedStore => ({
  store: async (event) => {
    const likeIds = db.select({ likeId: likesTable.likeId }).from(likesTable)
      .where(eq(likesTable.postId, event.eventPayload.postId));
    await db.batch([
      db.delete(localLikesTable).where(inArray(localLikesTable.likeId, likeIds)),
      db.delete(remoteLikesTable).where(inArray(remoteLikesTable.likeId, likeIds)),
      db.delete(likesTable).where(eq(likesTable.postId, event.eventPayload.postId)),
      db.delete(repostsTable).where(eq(repostsTable.postId, event.eventPayload.postId)),
      db.delete(emojiReactsTable).where(eq(emojiReactsTable.postId, event.eventPayload.postId)),
      db.delete(postImagesTable).where(eq(postImagesTable.postId, event.eventPayload.postId)),
      db.delete(postQuotesTable).where(eq(postQuotesTable.postId, event.eventPayload.postId)),
      db.delete(remotePostPollVotesTable).where(eq(remotePostPollVotesTable.postId, event.eventPayload.postId)),
      db.delete(remotePostPollsTable).where(eq(remotePostPollsTable.postId, event.eventPayload.postId)),
      db.delete(localPostsTable).where(eq(localPostsTable.postId, event.eventPayload.postId)),
      db.delete(directPostParticipantsTable).where(eq(directPostParticipantsTable.postId, event.eventPayload.postId)),
      db.delete(remotePostRecipientsTable).where(eq(remotePostRecipientsTable.postId, event.eventPayload.postId)),
      db.delete(remotePostsTable).where(eq(remotePostsTable.postId, event.eventPayload.postId)),
      db.delete(postsTable).where(eq(postsTable.postId, event.eventPayload.postId)),
      db.insert(domainEventsTable).values({
        eventId: event.eventId,
        aggregateId: event.aggregateId,
        aggregateName: event.aggregateName,
        aggregateState: null,
        eventName: event.eventName,
        eventPayload: JSON.stringify(event.eventPayload),
        occurredAt: new Date(event.occurredAt),
      }),
    ]);
    return RA.ok(undefined);
  },
});
