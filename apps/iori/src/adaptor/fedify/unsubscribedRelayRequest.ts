import type { FollowedByLocalActorResolverByActorUri } from '../../domain/follow/follow.ts';
import { Relay, type RelayResolverByActorUri, type RelayResolverByKeyUri } from '../../domain/relay/relay.ts';
import { RelayActorUri, type RelayKeyUri } from '../../domain/relay/relayUri.ts';

export type IsUnsubscribedRelayKeyDeps = Readonly<{
  relayResolverByKeyUri: RelayResolverByKeyUri;
  relayResolverByActorUri: RelayResolverByActorUri;
  followedByLocalActorResolverByActorUri: FollowedByLocalActorResolverByActorUri;
}>;

const actorUriBeforeFragment = (keyUri: RelayKeyUri): RelayActorUri => {
  const url = new URL(keyUri);
  url.hash = '';
  return RelayActorUri.orThrow(url.href);
};

export const createIsUnsubscribedRelayKey =
  (deps: IsUnsubscribedRelayKeyDeps) => async (keyUri: RelayKeyUri): Promise<boolean> => {
    const relay = (await deps.relayResolverByKeyUri.resolve({ keyUri })).val
      // 鍵の URL を記録していないリレーは、actor に '#' を付けた形だけを見分ける
      ?? (await deps.relayResolverByActorUri.resolve({ actorUri: actorUriBeforeFragment(keyUri) })).val;
    if (relay === undefined || Relay.isSubscribed(relay)) return false;
    return !(await deps.followedByLocalActorResolverByActorUri.resolve({ actorUri: relay.actorUri })).val;
  };
