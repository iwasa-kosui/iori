import { readIsLoggedIn } from '../api/navPrefetch.ts';
import { leaveGuard } from './leaveGuard.ts';
import { clearViewerData } from './viewerData.ts';

/** 最後に開いた文書の利用者。未ログインなら空にする */
const VIEWER_KEY = 'iori:viewer';

const readStored = (): string | undefined => {
  try {
    return localStorage.getItem(VIEWER_KEY) ?? undefined;
  } catch {
    return undefined;
  }
};

const write = (viewer: string): void => {
  try {
    localStorage.setItem(VIEWER_KEY, viewer);
  } catch {
    return;
  }
};

/** 前の利用者の内容が残る文書か。未ログインの文書は、だれの内容も持たない */
export const isLeftByViewer = (viewer: string, stored: string | undefined): boolean =>
  viewer !== '' && stored !== undefined && stored !== viewer;

const forget = (): void => {
  document.body.hidden = true;
  clearViewerData();
  leaveGuard.release();
  window.location.reload();
};

/** ほかのタブでのログアウトやアカウントの変更を見つけて、表示中の内容を破棄する */
export const watchViewer = (): void => {
  const viewer = document.getElementById('root')?.dataset.userId ?? '';
  if (viewer === '' && readIsLoggedIn(document)) return;
  write(viewer);
  window.addEventListener('storage', (event) => {
    if (event.key === VIEWER_KEY && isLeftByViewer(viewer, event.newValue ?? undefined)) forget();
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    if (isLeftByViewer(viewer, readStored())) forget();
    else document.body.hidden = false;
  });
};

/** ログアウトした後に戻る操作で、ブラウザーが残した文書の中身を見せない */
const hideAfterSignOut = (): void => {
  clearViewerData();
  window.addEventListener('pagehide', () => {
    document.body.hidden = true;
  }, { once: true });
};

/** ログアウトのフォームの送信で呼ぶ */
export const signOut = (event: Event): void => {
  if (!leaveGuard.isActive()) {
    hideAfterSignOut();
    return;
  }
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  void leaveGuard.confirm().then((isConfirmed) => {
    if (!isConfirmed) return;
    leaveGuard.release();
    hideAfterSignOut();
    form.submit();
  });
};
