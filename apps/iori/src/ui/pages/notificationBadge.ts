import {
  applyMessageBadge,
  initialMessagePolling,
  MESSAGES_READ_EVENT,
  pollUnreadMessages,
} from '../api/messageBadge.ts';
import { readIsLoggedIn } from '../api/navPrefetch.ts';
import {
  applyNotificationBadge,
  fetchUnreadNotificationCount,
  NOTIFICATIONS_READ_EVENT,
} from '../api/notificationBadge.ts';
import { messagesAccess } from '../router/messagesAccess.ts';
import { NAVIGATED_EVENT } from '../router/navigate.ts';

const POLL_INTERVAL_MS = 60 * 1000;

if (globalThis.window && readIsLoggedIn(document)) {
  const isOnNotificationsPage = () => window.location.pathname === '/notifications';
  const refresh = async () => {
    if (isOnNotificationsPage()) {
      applyNotificationBadge(document, 0);
      return;
    }
    if (document.visibilityState !== 'visible') return;
    const count = await fetchUnreadNotificationCount((input, init) => fetch(input, init));
    // 応答を待つ間に、通知の画面へ移ることがある
    if (count !== undefined) applyNotificationBadge(document, isOnNotificationsPage() ? 0 : count);
  };
  let wasOnNotificationsPage = isOnNotificationsPage();
  const refreshAfterMove = () => {
    const isOn = isOnNotificationsPage();
    if (isOn || wasOnNotificationsPage) void refresh();
    wasOnNotificationsPage = isOn;
  };
  void refresh();
  document.addEventListener('visibilitychange', () => void refresh());
  window.addEventListener(NAVIGATED_EVENT, refreshAfterMove);
  window.addEventListener(NOTIFICATIONS_READ_EVENT, () => void refresh());
  window.setInterval(() => void refresh(), POLL_INTERVAL_MS);

  let messagesUnavailable = false;
  let messagePolling = initialMessagePolling;
  const refreshMessages = async () => {
    if (messagesUnavailable || document.visibilityState !== 'visible') return;
    const polled = await pollUnreadMessages((input, init) => fetch(input, init), messagePolling);
    messagePolling = polled.polling;
    // Fediverse の会話の API は、サーバーの所有者にだけ件数を返す
    if (polled.fediverse !== undefined) messagesAccess.set(polled.fediverse !== 'unavailable');
    if (polled.unread === 'unavailable') messagesUnavailable = true;
    applyMessageBadge(document, typeof polled.unread === 'number' ? polled.unread : 0);
  };
  void refreshMessages();
  document.addEventListener('visibilitychange', () => void refreshMessages());
  window.addEventListener(MESSAGES_READ_EVENT, () => void refreshMessages());
  window.setInterval(() => void refreshMessages(), POLL_INTERVAL_MS);
}
