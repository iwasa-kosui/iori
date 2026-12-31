import { useEffect } from 'hono/jsx';

import { fetchIsInstanceAdmin } from '../api/mastodonClient.ts';
import { savedKind } from '../router/screenStore.ts';
import { useScreenState } from '../router/useScreenState.ts';

export type InstanceAdminState = Readonly<{ isAdmin: boolean; isResolved: boolean }>;

const adminKind = savedKind<InstanceAdminState>({
  scope: 'path',
  toSaved: (state) => state.isResolved ? state : undefined,
});

export const useIsInstanceAdmin = (): InstanceAdminState => {
  const [state, setState] = useScreenState<InstanceAdminState>(
    'settings:admin',
    () => ({ isAdmin: false, isResolved: false }),
    adminKind,
  );

  useEffect(() => {
    fetchIsInstanceAdmin().then(
      (isAdmin) => setState({ isAdmin, isResolved: true }),
      () => setState({ isAdmin: false, isResolved: true }),
    );
  }, []);

  return state;
};
