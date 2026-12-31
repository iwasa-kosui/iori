import type { RequestContext } from '@fedify/fedify';

import { INSTANCE_ACTOR_IDENTIFIER } from '../../adaptor/fedify/sharedKeyDispatcher.ts';
import { RelayActorUri, RelayInboxUrl, RelayKeyUri } from '../../domain/relay/relayUri.ts';

const LOOKUP_TIMEOUT_MS = 10 * 1000;

type ActorDocument = Readonly<{
  id?: string;
  inbox?: string;
  publicKey?: Readonly<{ id?: string }> | ReadonlyArray<Readonly<{ id?: string }>>;
}>;

export const lookupRelayActor = async (ctx: RequestContext<unknown>, relayActorUri: string) => {
  const documentLoader = await ctx.getDocumentLoader({ identifier: INSTANCE_ACTOR_IDENTIFIER });
  const response = await documentLoader(relayActorUri, { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
  const json = await response.document;
  if (!json || typeof json !== 'object') {
    throw new Error('Invalid response');
  }
  const actorData = json as ActorDocument;
  if (!actorData.inbox || !actorData.id) {
    throw new Error('Missing inbox or id');
  }
  const keyId = [actorData.publicKey].flat()[0]?.id;
  const keyUri = keyId === undefined ? undefined : RelayKeyUri.parse(keyId);
  return {
    inboxUrl: RelayInboxUrl.parseOrThrow(actorData.inbox),
    actorUri: RelayActorUri.parseOrThrow(actorData.id),
    keyUri: keyUri?.ok ? keyUri.val : null,
  };
};
