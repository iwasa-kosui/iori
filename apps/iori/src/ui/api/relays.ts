export type Relay = Readonly<{
  relayId: string;
  actorUri: string;
  status: string;
}>;

export type RelayOutcome = Readonly<{ ok: true }> | Readonly<{ ok: false; message: string }>;

export const fetchRelays = async (): Promise<readonly Relay[]> => {
  const response = await fetch('/api/iori/v1/relays');
  if (!response.ok) return [];
  const data = await response.json();
  return data.relays;
};

export const fetchRelaysOrThrow = async (): Promise<readonly Relay[]> => {
  const response = await fetch('/api/iori/v1/relays');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  return data.relays;
};

const CHANGED_MESSAGE = 'ほかの操作でリレーの状態が変わりました。もう一度お試しください';

export const addRelay = async (url: string): Promise<RelayOutcome> => {
  try {
    const response = await fetch('/api/iori/v1/relays', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    if (response.ok) {
      const { relay } = await response.json();
      return relay.status === 'unsubscribed' ? { ok: false, message: CHANGED_MESSAGE } : { ok: true };
    }
    return {
      ok: false,
      message: response.status === 422 ? 'URL の形式が正しくありません' : 'リレーを追加できませんでした',
    };
  } catch {
    return { ok: false, message: '通信に失敗しました。もう一度お試しください' };
  }
};

const operationFailureMessages: Readonly<Record<number, string>> = {
  401: 'ログインし直してください',
  403: 'リレーを変更する権限がありません',
  404: 'このリレーは登録されていません',
  409: CHANGED_MESSAGE,
};

const requestOperation = async (
  path: string,
  method: 'POST' | 'DELETE',
  toOutcome: (data: Readonly<{ undoFollow?: string }>) => RelayOutcome,
): Promise<RelayOutcome> => {
  try {
    const response = await fetch(`/api/iori/v1/relays/${path}`, { method });
    return response.ok
      ? toOutcome(await response.json())
      : { ok: false, message: operationFailureMessages[response.status] ?? 'リレーを変更できませんでした' };
  } catch {
    return { ok: false, message: '通信に失敗しました。もう一度お試しください' };
  }
};

export const unsubscribeRelay = (relayId: string): Promise<RelayOutcome> =>
  requestOperation(`${encodeURIComponent(relayId)}/unsubscribe`, 'POST', ({ undoFollow }) =>
    undoFollow === 'failed'
      ? { ok: false, message: '解除しましたが、リレーへの通知に失敗しました。再送してください' }
      : { ok: true });

export const deleteRelay = (relayId: string): Promise<RelayOutcome> =>
  requestOperation(encodeURIComponent(relayId), 'DELETE', () => ({ ok: true }));

export const relayHost = (relay: Relay): string => {
  try {
    return new URL(relay.actorUri).host;
  } catch {
    return relay.actorUri;
  }
};
