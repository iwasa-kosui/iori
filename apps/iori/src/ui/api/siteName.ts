export const readSiteName = (doc: Document, fallbackHost: string): string => {
  const siteName = doc.getElementById('root')?.dataset.siteName;
  return siteName === undefined || siteName === '' ? fallbackHost : siteName;
};
