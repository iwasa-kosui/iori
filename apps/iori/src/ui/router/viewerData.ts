import { clearHomeSnapshot } from '../hooks/homeSnapshotKey.ts';
import { clearShownData } from './shownData.ts';

export const clearViewerData = (): void => {
  clearShownData();
  clearHomeSnapshot();
};
