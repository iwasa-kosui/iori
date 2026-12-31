import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';

const migrationsDir = new URL('../../../../drizzle-d1/', import.meta.url);
const migrationFiles = readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
const targetIndex = migrationFiles.findIndex((name) => name.includes('relay_unsubscribe'));

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe('relay_unsubscribe migration', () => {
  it('既存のリレーと受信済みの投稿を残し、followUri を null にする', () => {
    if (targetIndex < 0) throw new Error('relay_unsubscribe の migration が見つからない');
    const sqlite = new DatabaseSync(':memory:');
    databases.push(sqlite);
    const migrate = (files: readonly string[]) => {
      for (const file of files) sqlite.exec(readFileSync(new URL(file, migrationsDir), 'utf8'));
    };
    migrate(migrationFiles.slice(0, targetIndex));
    sqlite.exec(`
      PRAGMA foreign_keys=OFF;
      INSERT INTO relays(relayId,inboxUrl,actorUri,status,createdAt,acceptedAt)
        VALUES ('r1','https://relay.example/inbox','https://relay.example/actor','accepted',1,2);
      INSERT INTO federated_timeline_items(federatedTimelineItemId,postId,relayId,receivedAt) VALUES ('f1','p1','r1',3);
    `);

    migrate([migrationFiles[targetIndex]!]);

    expect(sqlite.prepare('SELECT * FROM relays').all()).toEqual([{
      relayId: 'r1',
      inboxUrl: 'https://relay.example/inbox',
      actorUri: 'https://relay.example/actor',
      status: 'accepted',
      createdAt: 1,
      acceptedAt: 2,
      followUri: null,
    }]);
    expect(sqlite.prepare('SELECT relayId FROM federated_timeline_items').all()).toEqual([{ relayId: 'r1' }]);
  });
});
