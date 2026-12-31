import { RA } from '@iwasa-kosui/result';
import { count, eq } from 'drizzle-orm';

import {
  AccountAuthentication,
  type AccountAuthenticationResolver,
  PasskeyCount,
} from '../../../domain/authentication/accountAuthentication.ts';
import type { IoriD1Db } from '../client.ts';
import { passkeyCredentialsTable, userPasswordsTable } from '../schema.ts';

export const createD1AccountAuthenticationResolver = (db: IoriD1Db): AccountAuthenticationResolver => ({
  resolve: async (userId) => {
    const [password] = await db.select({ userId: userPasswordsTable.userId }).from(userPasswordsTable)
      .where(eq(userPasswordsTable.userId, userId)).limit(1);
    const [passkeys] = await db.select({ count: count() }).from(passkeyCredentialsTable)
      .where(eq(passkeyCredentialsTable.userId, userId));
    return RA.ok(AccountAuthentication.of({
      userId,
      password: password === undefined ? undefined : { userId },
      passkeyCount: PasskeyCount.orThrow(passkeys?.count ?? 0),
    }));
  },
});
