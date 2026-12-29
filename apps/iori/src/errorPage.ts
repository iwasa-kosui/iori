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
  <body>
    <main class="mx-auto max-w-[440px] px-3 py-12">
      <div class="rounded-card bg-paper p-6 shadow-card">
        <h1 class="mb-2 text-xl font-bold text-ink">${t('errorPage.title')}</h1>
        <p class="text-muted">${t('errorPage.retryHint')}</p>
        <p class="mt-5 flex flex-wrap justify-end gap-2">
          <a href="/" class="inline-flex h-11 items-center rounded-xl bg-field px-5 font-semibold text-ink">${
    t('errorPage.home')
  }</a>
          <a href="" class="inline-flex h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-hover">${
    t('errorPage.reload')
  }</a>
        </p>
      </div>
    </main>
  </body>
</html>`;
};
