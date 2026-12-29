const comparable = (value: unknown): string =>
  JSON.stringify(value, (_key, field: unknown) =>
    typeof field === 'string'
      ? field.replaceAll('\r\n', '\n')
      : typeof field === 'object' && field !== null && !Array.isArray(field)
      ? Object.fromEntries(Object.entries(field).sort(([a], [b]) => a.localeCompare(b)))
      : field) ?? '';

export const hasChanges = <T>(saved: T, draft: T): boolean => comparable(saved) !== comparable(draft);
