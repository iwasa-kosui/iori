export const SETTINGS_CHANGED_EVENT = 'iori:settings-changed';

export const notifySettingsChanged = (): void => {
  globalThis.window?.dispatchEvent(new Event(SETTINGS_CHANGED_EVENT));
};
