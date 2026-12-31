import type { InstanceLocale } from '../domain/instanceSettings/instanceSettings.ts';
import { jaScreenNames } from './screenNames.ja.ts';

export type ScreenNameKey = keyof typeof jaScreenNames;

const screenNamesByLocale: Readonly<Record<InstanceLocale, Readonly<Record<ScreenNameKey, string>>>> = {
  ja: jaScreenNames,
};

export const screenNamesOf = (locale: string | undefined): (key: ScreenNameKey) => string => {
  const names = screenNamesByLocale[locale as InstanceLocale] ?? jaScreenNames;
  return (key) => names[key];
};
