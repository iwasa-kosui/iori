import { html, raw } from 'hono/html';

import type { InstanceLocale } from '../../../domain/instanceSettings/instanceSettings.ts';
import type { OAuthApplication } from '../../../domain/oauth/oauthApplication.ts';
import { RedirectUri } from '../../../domain/oauth/redirectUri.ts';
import type { Scope } from '../../../domain/oauth/scope.ts';
import { layoutStyle } from '../../../layoutAssets.ts';

export type ConsentPageProps = Readonly<{
  locale: InstanceLocale;
  application: OAuthApplication;
  scopes: ReadonlyArray<Scope>;
  redirectUri: string;
  hiddenFields: ReadonlyArray<readonly [string, string]>;
}>;

const scopeGroups = ['read', 'write', 'follow', 'push', 'profile'] as const;

type ScopeGroup = (typeof scopeGroups)[number];

const messages = {
  ja: {
    consentTitle: 'アプリの連携',
    requests: (name: string) => `${name} がアカウントへのアクセスを求めています`,
    website: 'ウェブサイト',
    permissions: '許可する操作',
    scopes: {
      read: '読み取り',
      write: '書き込み',
      follow: 'フォローの管理',
      push: 'プッシュ通知',
      profile: 'プロフィールの読み取り',
    } satisfies Record<ScopeGroup, string>,
    codeShown: '認可コードはこの画面に表示します',
    codeSentTo: '認可コードの送信先',
    approve: '許可する',
    deny: '拒否する',
    codeTitle: '認可コード',
    codeHint: 'このコードをコピーして、アプリに貼り付けてください',
    errorTitle: 'アプリを連携できませんでした',
    errorDetail: '詳細',
  },
  en: {
    consentTitle: 'Authorize application',
    requests: (name: string) => `${name} is requesting access to your account`,
    website: 'Website',
    permissions: 'It will be able to',
    scopes: {
      read: 'Read',
      write: 'Write',
      follow: 'Manage follows',
      push: 'Push notifications',
      profile: 'Read your profile',
    } satisfies Record<ScopeGroup, string>,
    codeShown: 'The authorization code will be shown on screen',
    codeSentTo: 'The authorization code will be sent to',
    approve: 'Authorize',
    deny: 'Deny',
    codeTitle: 'Authorization code',
    codeHint: 'Copy this code and paste it into the application',
    errorTitle: 'Authorization error',
    errorDetail: 'Details',
  },
} as const;

const pageStyle = `
html body { display: flex; justify-content: center; align-items: flex-start; padding: 48px 12px; }
main { width: 100%; max-width: 440px; }
.card { background: rgb(var(--paper)); box-shadow: var(--shadow); border-radius: 16px; padding: 24px; overflow-wrap: anywhere; }
h1 { font-size: 20px; line-height: 1.4; margin: 0 0 12px; }
p { margin: 0 0 12px; }
ul { margin: 0 0 12px; padding: 0; list-style: none; }
.muted { color: rgb(var(--muted)); font-size: 13px; }
code { font-size: 13px; }
.code { display: block; padding: 12px; border-radius: 12px; background: rgb(var(--field)); user-select: all; }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 20px; }
button { font: inherit; font-weight: 600; height: 44px; padding: 0 20px; border: 0; border-radius: 12px; cursor: pointer; background: rgb(var(--field)); color: rgb(var(--ink)); }
button[value='approve'] { background: rgb(var(--accent)); color: #fff; }
`;

const layout = (locale: InstanceLocale, title: string, body: unknown) =>
  html`<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="robots" content="noindex">
    <title>${title}</title>
    <style>${raw(layoutStyle)}${raw(pageStyle)}</style>
  </head>
  <body><main><div class="card">${body}</div></main></body>
</html>`;

const describeRedirectDestination = (redirectUri: string): string => {
  try {
    const url = new URL(redirectUri);
    if (url.origin !== 'null') {
      return url.origin;
    }
    return url.host.length > 0 ? `${url.protocol}//${url.host}` : redirectUri;
  } catch {
    return redirectUri;
  }
};

const renderCodeDestination = (locale: InstanceLocale, redirectUri: string) =>
  RedirectUri.isOob(redirectUri)
    ? html`<p class="muted">${messages[locale].codeShown}</p>`
    : html`<p class="muted">${messages[locale].codeSentTo} <code>${
      describeRedirectDestination(redirectUri)
    }</code></p>`;

const renderScope = (locale: InstanceLocale, scope: string) => {
  const group = scopeGroups.find((name) => scope === name || scope.startsWith(`${name}:`));
  return html`<li>${
    group === undefined ? '' : messages[locale].scopes[group]
  } <code class="muted">${scope}</code></li>`;
};

export const renderConsentPage = (
  { locale, application, scopes, redirectUri, hiddenFields }: ConsentPageProps,
) => {
  const t = messages[locale];
  return layout(
    locale,
    t.consentTitle,
    html`
    <h1>${t.consentTitle}</h1>
    <p>${t.requests(application.name)}</p>
    ${
      application.website === null
        ? ''
        : html`<p class="muted">${t.website}: ${application.website}</p>`
    }
    <p class="muted">${t.permissions}</p>
    <ul>${scopes.map((scope) => renderScope(locale, scope))}</ul>
    ${renderCodeDestination(locale, redirectUri)}
    <form method="post" action="/oauth/authorize">
      ${hiddenFields.map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}
      <div class="actions">
        <button type="submit" name="decision" value="deny">${t.deny}</button>
        <button type="submit" name="decision" value="approve">${t.approve}</button>
      </div>
    </form>`,
  );
};

export const renderOobCodePage = (locale: InstanceLocale, code: string) => {
  const t = messages[locale];
  return layout(
    locale,
    t.codeTitle,
    html`
    <h1>${t.codeTitle}</h1>
    <p>${t.codeHint}</p>
    <p class="code"><code>${code}</code></p>`,
  );
};

export const renderErrorPage = (locale: InstanceLocale, message: string) => {
  const t = messages[locale];
  return layout(
    locale,
    t.errorTitle,
    html`
    <h1>${t.errorTitle}</h1>
    <p class="muted">${t.errorDetail}: <span lang="en">${message}</span></p>`,
  );
};
