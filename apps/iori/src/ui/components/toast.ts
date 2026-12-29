import { hideFromTop, showOnTop } from './popup.ts';

export type ToastTone = 'success' | 'error';

const DURATION_MS: Readonly<Record<ToastTone, number>> = { success: 1800, error: 5000 };

type Elements = Readonly<{
  view: HTMLDivElement;
  live: Readonly<Record<ToastTone, HTMLDivElement>>;
}>;

let elements: Elements | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

// 読み上げの対象は、内容が変わる前から画面に置いておく必要がある
const liveRegion = (role: 'status' | 'alert'): HTMLDivElement => {
  const region = document.createElement('div');
  region.setAttribute('role', role);
  region.className = 'sr-only';
  document.body.append(region);
  return region;
};

const createElements = (): Elements => {
  const view = document.createElement('div');
  view.setAttribute('aria-hidden', 'true');
  view.setAttribute('popover', 'manual');
  view.hidden = true;
  document.body.append(view);
  return { view, live: { success: liveRegion('status'), error: liveRegion('alert') } };
};

const hide = (view: HTMLDivElement): void => {
  hideFromTop(view);
  view.hidden = true;
};

/** 画面の上に1文を短く出す。文は1文にする */
export const showToast = (message: string, tone: ToastTone = 'success'): void => {
  if (globalThis.document?.body === undefined) return;
  elements ??= createElements();
  const { view, live } = elements;
  live.success.textContent = '';
  live.error.textContent = '';
  setTimeout(() => (live[tone].textContent = message), 50);
  view.className = `popup toast glass ${tone === 'error' ? 'toast-error' : ''}`;
  view.textContent = message;
  // ダイアログより後に開くと前に出るので、開き直す
  hide(view);
  view.hidden = false;
  // popover が使えないと開いたダイアログの後ろに隠れるので、その中へ移す
  if (typeof view.showPopover !== 'function') {
    ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(view);
  }
  showOnTop(view);
  clearTimeout(timer);
  timer = setTimeout(() => hide(view), DURATION_MS[tone]);
};
