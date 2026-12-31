import { sql } from 'drizzle-orm';

import type { PasskeyCredentialId } from '../../../domain/passkey/passkeyCredentialId.ts';
import type { SessionId } from '../../../domain/session/sessionId.ts';
import type { UserId } from '../../../domain/user/userId.ts';
import { passkeyCredentialsTable, sessionsTable, userPasswordsTable } from '../schema.ts';

export const passwordExists = (userId: UserId) =>
  sql`exists (select 1 from ${userPasswordsTable} where ${userPasswordsTable.userId} = ${userId})`;

export const passkeyOwnedBy = (userId: UserId, credentialId: PasskeyCredentialId) =>
  sql`exists (select 1 from ${passkeyCredentialsTable} where ${passkeyCredentialsTable.credentialId} = ${credentialId} and ${passkeyCredentialsTable.userId} = ${userId})`;

export const sessionOwnedBy = (userId: UserId, sessionId: SessionId) =>
  sql`exists (select 1 from ${sessionsTable} where ${sessionsTable.sessionId} = ${sessionId} and ${sessionsTable.userId} = ${userId})`;
