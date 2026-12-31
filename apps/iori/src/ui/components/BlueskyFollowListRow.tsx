import { useRef, useState } from 'hono/jsx';

import { blueskyFollowFailureMessage, followBlueskyActor, unfollowBlueskyActor } from '../api/blueskyProfileClient.ts';
import type { BlueskyActor } from '../hooks/postChange.ts';
import { publishPostChange } from '../router/postChanges.ts';
import { BlueskyActorRow } from './BlueskyActorRow.tsx';
import { FollowToggleButton } from './FollowToggleButton.tsx';
import { showToast } from './toast.ts';

type Props = Readonly<{ actor: BlueskyActor; href: string; viewerDid: string }>;

export const BlueskyFollowListRow = ({ actor, href, viewerDid }: Props) => {
  const following = actor.followedByMe;
  const followUri = actor.followUri ?? undefined;
  const [isToggling, setIsToggling] = useState(false);
  const isTogglingRef = useRef(false);

  const toggle = async () => {
    if (isTogglingRef.current) return;
    isTogglingRef.current = true;
    setIsToggling(true);
    try {
      if (following) {
        await unfollowBlueskyActor(actor.did, followUri);
        publishPostChange({ kind: 'blueskyRelationChanged', did: actor.did, relation: { followUri: null } });
      } else {
        const result = await followBlueskyActor(actor.did, followUri);
        publishPostChange({
          kind: 'blueskyRelationChanged',
          did: actor.did,
          relation: { followUri: result.followUri },
        });
      }
    } catch (error) {
      console.error(following ? 'Failed to unfollow:' : 'Failed to follow:', error);
      showToast(blueskyFollowFailureMessage(error), 'error');
    } finally {
      isTogglingRef.current = false;
      setIsToggling(false);
    }
  };

  if (actor.did === viewerDid) return <BlueskyActorRow actor={actor} href={href} />;
  return (
    <BlueskyActorRow
      actor={actor}
      href={href}
      trailing={<FollowToggleButton following={following} disabled={isToggling} onClick={toggle} />}
    />
  );
};
