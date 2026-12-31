import { Relay } from '../../../domain/relay/relay.ts';
import { relaysTable } from '../schema.ts';

export const reconstructD1Relay = (row: typeof relaysTable.$inferSelect): Relay =>
  Relay.parseOrThrow({
    relayId: row.relayId,
    inboxUrl: row.inboxUrl,
    actorUri: row.actorUri,
    status: row.status,
    createdAt: row.createdAt.getTime(),
    // 承認の日時を持たない承認済みの行があっても、読み込みに失敗させない
    acceptedAt: row.acceptedAt?.getTime() ?? (row.status === 'accepted' ? row.createdAt.getTime() : null),
    followUri: row.followUri,
    lastUnsubscribedAt: row.lastUnsubscribedAt?.getTime() ?? null,
    keyUri: row.keyUri,
    undoSentAt: row.undoSentAt?.getTime() ?? null,
  });
