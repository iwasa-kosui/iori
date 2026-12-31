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
      const { follow } = await response.json();
      return follow === 'failed'
        ? { ok: false, message: '購読の申請をリレーに送信できませんでした。再送してください' }
        : follow === 'skipped'
        ? { ok: false, message: CHANGED_MESSAGE }
        : { ok: true };
    }
    const { type } = await response.json().catch(() => ({}));
    if (type === 'RelayAlreadyExistsError') return { ok: false, message: '同じ宛先のリレーがすでに登録されています' };
    return {
      ok: false,
      message: response.status === 422 ? 'URL の形式が正しくありません' : 'リレーを追加できませんでした',
    };
  } catch {
    return { ok: false, message: '通信に失敗しました。もう一度お試しください' };
  }
};

const unsubscribeFailureMessages: Readonly<Record<number, string>> = {
  401: 'ログインし直してください',
  403: 'リレーを解除する権限がありません',
  404: 'このリレーは登録されていません',
  409: CHANGED_MESSAGE,
};

export const unsubscribeRelay = async (relayId: string): Promise<RelayOutcome> => {
  try {
    const response = await fetch(`/api/iori/v1/relays/${encodeURIComponent(relayId)}/unsubscribe`, { method: 'POST' });
    if (!response.ok) {
      return { ok: false, message: unsubscribeFailureMessages[response.status] ?? 'リレーを解除できませんでした' };
    }
    const { undoFollow } = await response.json();
    return undoFollow === 'failed'
      ? { ok: false, message: '解除しましたが、リレーへの通知に失敗しました。再送してください' }
      : { ok: true };
  } catch {
    return { ok: false, message: '通信に失敗しました。もう一度お試しください' };
  }
};

export const relayHost = (relay: Relay): string => {
  try {
    return new URL(relay.actorUri).host;
  } catch {
    return relay.actorUri;
  }
};
