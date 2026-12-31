const SNAPSHOT_VERSION = 2;
const KEY_PREFIX = `iori:home-snapshot:v${SNAPSHOT_VERSION}:`;

const currentUserId = (): string | undefined => {
  try {
    const userId = document.getElementById('root')?.dataset.userId;
    return userId === undefined || userId === '' ? undefined : userId;
  } catch {
    return undefined;
  }
};

export const homeSnapshotKey = (): string | undefined => {
  const userId = currentUserId();
  return userId === undefined ? undefined : `${KEY_PREFIX}${userId}`;
};

export const clearHomeSnapshot = (): void => {
  try {
    const key = homeSnapshotKey();
    if (key !== undefined) localStorage.removeItem(key);
  } catch {
    return;
  }
};
