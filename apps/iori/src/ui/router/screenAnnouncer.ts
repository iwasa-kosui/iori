const ANNOUNCE_DELAY_MS = 50;

let region: HTMLElement | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

// 読み上げの対象は、内容が変わる前から画面に置いておく必要がある
export const prepareAnnouncer = (): void => {
  if (region?.isConnected) return;
  region = document.createElement('div');
  region.setAttribute('role', 'status');
  region.className = 'sr-only';
  document.body.append(region);
};

export const announceScreen = (name: string): void => {
  if (region === undefined) return;
  region.textContent = '';
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (region !== undefined) region.textContent = name;
  }, ANNOUNCE_DELAY_MS);
};
