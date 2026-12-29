import type { InstanceLocale } from './domain/instanceSettings/instanceSettings.ts';
import { createTranslator } from './i18n/translator.ts';
import { layoutStyle, tailwindConfigScript } from './layoutAssets.ts';

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export const renderErrorPage = (siteName: string, locale: InstanceLocale): string => {
  const t = createTranslator(locale);
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="color-scheme" content="light dark">
    <title>${t('errorPage.title')} | ${escapeHtml(siteName)}</title>
    <meta name="robots" content="noindex">
    <script src="https://cdn.tailwindcss.com"></script>
    <style>${layoutStyle}</style>
    <script>${tailwindConfigScript}</script>
  </head>
  <body class="min-h-screen bg-canvas text-ink md:bg-page">
    <main class="relative mx-auto max-w-2xl px-4 py-8 md:mt-3 md:rounded-panel md:border md:border-line md:bg-canvas md:px-8">
      <h1>${t('errorPage.title')}</h1>
      <p>${t('errorPage.retryHint')}</p>
      <p>
        <a href="">${t('errorPage.reload')}</a>
        <a href="/">${t('errorPage.home')}</a>
      </p>
    </main>
  </body>
</html>`;
};
