/** サーバーが購読を消した後に、この端末の購読だけを登録し直す */
export const resubscribeThisDevice = async (): Promise<void> => {
  const registration = await globalThis.navigator?.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  const res = await fetch('/api/iori/v1/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!res.ok) throw new Error(`The push subscription failed: ${res.status}`);
};
