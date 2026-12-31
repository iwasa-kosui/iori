import { z } from 'zod/v4';

const SUBSCRIBER_KEY = 'iori:push-subscriber';

const registrationZodType = z.object({ registration: z.enum(['registered', 'absent']), userId: z.string() });

const readSubscriber = (): string | null => {
  try {
    return localStorage.getItem(SUBSCRIBER_KEY);
  } catch {
    return null;
  }
};

const rememberSubscriber = (userId: string): void => {
  try {
    localStorage.setItem(SUBSCRIBER_KEY, userId);
  } catch {
    return;
  }
};

const post = async (path: 'registration' | 'subscribe', body: unknown): Promise<Response> => {
  const res = await fetch(`/api/iori/v1/push/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`The push ${path} request failed: ${res.status}`);
  return res;
};

const fetchRegistration = async ({ endpoint }: PushSubscription) =>
  registrationZodType.parse(await (await post('registration', { endpoint })).json());

/** この端末の購読がサーバーから消えていれば登録し直す。ほかの利用者の購読は引き継がない */
export const syncThisDevice = async (): Promise<'subscribed' | 'notSubscribed'> => {
  const worker = await globalThis.navigator?.serviceWorker?.getRegistration();
  const subscription = await worker?.pushManager?.getSubscription();
  if (!subscription) return 'notSubscribed';
  const { registration, userId } = await fetchRegistration(subscription);
  if (registration === 'registered') {
    rememberSubscriber(userId);
    return 'subscribed';
  }
  if (readSubscriber() !== userId) return 'notSubscribed';
  try {
    await post('subscribe', subscription.toJSON());
  } catch (error) {
    // 同時に開いた別の画面が先に登録していることがある
    if ((await fetchRegistration(subscription)).registration === 'absent') throw error;
  }
  return 'subscribed';
};

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
};

export const subscribeThisDevice = async (): Promise<void> => {
  const worker = await navigator.serviceWorker.register('/sw.js');
  // 同じ endpoint を使い回すと、前の利用者の購読がサーバーに残っている場合に登録できない
  await (await worker.pushManager.getSubscription())?.unsubscribe();
  const response = await fetch('/api/v1/push/vapid-public-key');
  const { publicKey } = await response.json() as { publicKey: string };
  const subscription = await worker.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  await post('subscribe', subscription.toJSON());
  await syncThisDevice().catch(() => undefined);
};
