import { clearHomeSnapshot } from '../hooks/homeSnapshot.ts';
import { clearShownData } from './shownData.ts';

export const clearViewerData = (): void => {
  clearShownData();
  clearHomeSnapshot();
};
