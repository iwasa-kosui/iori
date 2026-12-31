import { type StatusUpdater, usePostActions, type UsePostActionsReturn } from './usePostActions.ts';

export const useStatusListActions = (updateStatus?: StatusUpdater): UsePostActionsReturn =>
  usePostActions(updateStatus === undefined ? {} : { updateStatus });
