import { sql } from 'drizzle-orm';

import type { PasskeyCredentialId } from '../../../domain/passkey/passkeyCredentialId.ts';
import type { UserId } from '../../../domain/user/userId.ts';
import { passkeyCredentialsTable, userPasswordsTable } from '../schema.ts';

export const passwordExists = (userId: UserId) =>
  sql`exists (select 1 from ${userPasswordsTable} where ${userPasswordsTable.userId} = ${userId})`;

export const passkeyOwnedBy = (userId: UserId, credentialId: PasskeyCredentialId) =>
  sql`exists (select 1 from ${passkeyCredentialsTable} where ${passkeyCredentialsTable.credentialId} = ${credentialId} and ${passkeyCredentialsTable.userId} = ${userId})`;
