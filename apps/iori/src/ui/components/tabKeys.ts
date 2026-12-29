export const nextTabByKey = <T extends string>(ids: readonly T[], current: T, key: string): T | undefined => {
  const index = ids.indexOf(current);
  if (index < 0) return undefined;
  switch (key) {
    case 'ArrowRight':
      return ids[(index + 1) % ids.length];
    case 'ArrowLeft':
      return ids[(index - 1 + ids.length) % ids.length];
    case 'Home':
      return ids[0];
    case 'End':
      return ids[ids.length - 1];
    default:
      return undefined;
  }
};

export const tabOfSearch = <T extends string>(ids: readonly [T, ...T[]], search: string, param = 'tab'): T => {
  const value = new URLSearchParams(search).get(param);
  return ids.find((id) => id === value) ?? ids[0];
};

export const searchWithTab = <T extends string>(search: string, first: T, id: T, param = 'tab'): string => {
  const params = new URLSearchParams(search);
  if (id === first) params.delete(param);
  else params.set(param, id);
  const next = params.toString();
  return next === '' ? '' : `?${next}`;
};
