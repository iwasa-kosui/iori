import { useEffect, useState } from 'hono/jsx';

import { SettingRow } from './settings/SettingRow.tsx';
import { secondaryButtonClass } from './styles.ts';

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

const isIOS = () => {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

const isInStandaloneMode = () => {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as unknown as { standalone?: boolean }).standalone === true;
};

export const PushSubscriptionSection = () => {
  const [pushStatus, setPushStatus] = useState<
    'checking' | 'subscribed' | 'available' | 'unsupported' | 'ios-guide' | 'error'
  >('checking');
  const [isSubscribing, setIsSubscribing] = useState(false);

  useEffect(() => {
    const check = async () => {
      const ios = isIOS();
      const standalone = isInStandaloneMode();

      if (ios && !standalone) {
        setPushStatus('ios-guide');
        return;
      }

      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setPushStatus('unsupported');
        return;
      }

      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        setPushStatus(subscription ? 'subscribed' : 'available');
      } catch {
        setPushStatus('available');
      }
    };
    check();
  }, []);

  const handleSubscribe = async () => {
    setIsSubscribing(true);
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      const response = await fetch('/api/v1/push/vapid-public-key');
      const { publicKey } = await response.json();

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      await fetch('/api/iori/v1/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });

      setPushStatus('subscribed');
    } catch {
      setPushStatus('error');
    } finally {
      setIsSubscribing(false);
    }
  };

  return (
    <div>
      <SettingRow
        label='プッシュ通知'
        hint={
          <span role='status'>
            {pushStatus === 'subscribed'
              ? '有効'
              : pushStatus === 'unsupported'
              ? 'このブラウザーはプッシュ通知に対応していません'
              : pushStatus === 'error'
              ? 'プッシュ通知を有効にできませんでした'
              : 'いいねされたときに通知します'}
          </span>
        }
      >
        {pushStatus === 'available' && (
          <button
            type='button'
            onClick={handleSubscribe}
            disabled={isSubscribing}
            class={secondaryButtonClass}
            aria-label='プッシュ通知を有効にする'
          >
            有効にする
          </button>
        )}
      </SettingRow>

      {pushStatus === 'ios-guide' && (
        <div class='mt-3 text-sm text-muted'>
          <p>iOS 16.4 以降では、ホーム画面に追加したアプリで通知を受け取れます。</p>
          <ol class='mt-2 list-decimal space-y-1 pl-5'>
            <li>
              Safari の下部にある<strong>共有</strong>ボタンをタップします
            </li>
            <li>
              <strong>「ホーム画面に追加」</strong>をタップします
            </li>
            <li>
              右上の<strong>「追加」</strong>をタップします
            </li>
            <li>ホーム画面からアプリを開き、この画面に戻ります</li>
          </ol>
        </div>
      )}
    </div>
  );
};
