import { useCallback, useEffect, useState } from 'hono/jsx';

import { isPasskeyApiError } from '../../api/passkeyClient.ts';
import { fetchSignInMethods, type SignInMethods } from '../../api/passwordClient.ts';
import { leaveForSignIn } from '../../router/shownData.ts';

export type SignInMethodsState = Readonly<{
  methods: SignInMethods | undefined;
  failed: boolean;
  /** 読み込めなかった場合は undefined を返す */
  reload: () => Promise<SignInMethods | undefined>;
}>;

export const useSignInMethods = (): SignInMethodsState => {
  const [methods, setMethods] = useState<SignInMethods | undefined>(undefined);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const fetched = await fetchSignInMethods();
      setMethods(fetched);
      setFailed(false);
      return fetched;
    } catch (error) {
      if (isPasskeyApiError(error) && error.status === 401) {
        leaveForSignIn();
        return undefined;
      }
      setFailed(true);
      return undefined;
    }
  }, []);

  useEffect(() => {
    void reload();
  }, []);

  return { methods, failed, reload };
};
