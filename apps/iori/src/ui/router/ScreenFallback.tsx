import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { LoadFailure, Loading } from '../components/Notice.tsx';
import { ProfilePlaceholder, TimelinePlaceholder } from '../components/Placeholder.tsx';
import type { InPageScreen } from './inPageRoutes.ts';

const POST_SCREENS: readonly InPageScreen[] = ['home', 'likedPosts', 'bookmarks', 'federatedTimeline'];
const PROFILE_SCREENS: readonly InPageScreen[] = ['localUser', 'remoteUser', 'blueskyProfile'];

/** PageHeader と同じ位置に置く */
const Title = ({ children }: Readonly<{ children: string }>) => (
  <h1 class='mb-4 flex min-h-10 items-center text-xl font-bold text-ink'>{children}</h1>
);

/** 画面のスクリプトを待つ間に出す場所取り */
export const ScreenPlaceholder = ({ screen, name }: Readonly<{ screen: InPageScreen; name: string }>) => {
  if (POST_SCREENS.includes(screen)) {
    return <TimelinePlaceholder withComposer={screen === 'home' && readIsLoggedIn(document)} />;
  }
  if (PROFILE_SCREENS.includes(screen)) return <ProfilePlaceholder withSiteRow={screen === 'localUser'} />;
  return (
    <section>
      <Title>{name}</Title>
      <Loading />
    </section>
  );
};

export const ScreenFailure = (
  { name, message, onRetry }: Readonly<{ name: string; message: string; onRetry: () => void }>,
) => (
  <section>
    <Title>{name}</Title>
    <LoadFailure message={message} onRetry={onRetry} />
  </section>
);
