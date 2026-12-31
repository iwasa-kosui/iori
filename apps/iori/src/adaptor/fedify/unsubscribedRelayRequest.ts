import type { FollowedByLocalActorResolverByActorUri } from '../../domain/follow/follow.ts';
import { Relay, type RelayResolverByActorUri } from '../../domain/relay/relay.ts';
import { RelayActorUri } from '../../domain/relay/relayUri.ts';

const KEY_ID_PARAMETER = /\bkeyid="([^"]+)"/i;

const signerActorUriOf = (headers: Headers): RelayActorUri | undefined => {
  const signature = headers.get('Signature-Input') ?? headers.get('Signature');
  const keyId = signature === null ? undefined : KEY_ID_PARAMETER.exec(signature)?.[1];
  if (keyId === undefined || !URL.canParse(keyId)) return undefined;
  const actorUri = new URL(keyId);
  actorUri.hash = '';
  return RelayActorUri.orThrow(actorUri.href);
};

export type IsFromUnsubscribedRelayDeps = Readonly<{
  relayResolverByActorUri: RelayResolverByActorUri;
  followedByLocalActorResolverByActorUri: FollowedByLocalActorResolverByActorUri;
}>;

// 転送された活動の送り元は HTTP の署名にしか現れず、Queue に入った後は分からないので、受信の時点で捨てる
export const createIsFromUnsubscribedRelay =
  (deps: IsFromUnsubscribedRelayDeps) => async (request: Request): Promise<boolean> => {
    const actorUri = signerActorUriOf(request.headers);
    if (actorUri === undefined) return false;
    const relay = (await deps.relayResolverByActorUri.resolve({ actorUri })).val;
    if (relay === undefined || Relay.isSubscribed(relay)) return false;
    return !(await deps.followedByLocalActorResolverByActorUri.resolve({ actorUri })).val;
  };
