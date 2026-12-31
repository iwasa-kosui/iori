const STORAGE_KEY = 'iori:screen-reload';
const WINDOW_MS = 30 * 1000;

type LastReload = Readonly<{ url: string; at: number }>;

const read = (): LastReload | undefined => {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<LastReload> | null;
    return typeof value?.url === 'string' && typeof value.at === 'number'
      ? { url: value.url, at: value.at }
      : undefined;
  } catch {
    return undefined;
  }
};

/** 読み込みに失敗した画面を開き直してよいか。同じ URL で続けて失敗したら、繰り返さないように false を返す */
export const takeReload = (url: string, now: number = Date.now()): boolean => {
  const last = read();
  if (last !== undefined && last.url === url && now - last.at >= 0 && now - last.at < WINDOW_MS) return false;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ url, at: now } satisfies LastReload));
  } catch {
    // 記録できないと、繰り返しを止められない
    return false;
  }
  return true;
};
