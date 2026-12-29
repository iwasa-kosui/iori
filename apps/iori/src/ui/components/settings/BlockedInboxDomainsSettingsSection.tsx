import { useEffect, useState } from 'hono/jsx';

import type { PlainMessageKey, Translator } from '../../../i18n/translator.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import {
  addBlockedInboxDomain,
  type BlockedInboxDomain,
  fetchBlockedInboxDomains,
  removeBlockedInboxDomain,
} from '../../api/mastodonClient.ts';
import { Notice } from '../Notice.tsx';
import { dangerTextButtonClass, hintClass, inputClass, secondaryButtonClass } from '../styles.ts';
import { type BlockedInboxDomainFailure, classifyBlockedInboxDomainFailure } from './blockedInboxDomainFailure.ts';
import { formatInviteDate } from './registrationInvites.ts';
import { SettingsSection } from './SettingsSection.tsx';

const failureKeys: Readonly<Record<BlockedInboxDomainFailure, PlainMessageKey>> = {
  alreadyBlocked: 'blockedInboxDomainsSettings.alreadyBlocked',
  invalidDomain: 'blockedInboxDomainsSettings.invalidDomain',
  notFound: 'blockedInboxDomainsSettings.notFound',
  forbidden: 'blockedInboxDomainsSettings.forbidden',
  failed: 'blockedInboxDomainsSettings.failed',
};

type Props = Readonly<{
  t: Translator;
  domains: readonly BlockedInboxDomain[] | undefined;
  loadFailed: boolean;
  domain: string;
  isAdding: boolean;
  removingDomain: string | undefined;
  errorText: string | undefined;
  onDomainInput: (value: string) => void;
  onSubmit: (e: Event) => void;
  onRemove: (domain: string) => void;
}>;

export const BlockedInboxDomainsSettingsView = (
  { t, domains, loadFailed, domain, isAdding, removingDomain, errorText, onDomainInput, onSubmit, onRemove }: Props,
) => (
  <SettingsSection id='blocked-inbox-domains' title={t('blockedInboxDomainsSettings.title')}>
    <div class='space-y-3'>
      <p class={hintClass}>{t('blockedInboxDomainsSettings.description')}</p>
      {domains === undefined
        ? (
          <p class='text-sm text-muted'>
            {loadFailed ? t('blockedInboxDomainsSettings.loadFailed') : t('common.loading')}
          </p>
        )
        : domains.length === 0
        ? <p class='text-sm text-muted'>{t('blockedInboxDomainsSettings.empty')}</p>
        : (
          <ul class='divide-y divide-line border-b border-line'>
            {domains.map((blocked) => (
              <li key={blocked.domain} class='flex items-center justify-between gap-3 py-3'>
                <span class='min-w-0'>
                  <span class='block break-all text-sm text-ink'>{blocked.domain}</span>
                  <span class={`${hintClass} block`}>
                    {t('blockedInboxDomainsSettings.addedAt', { date: formatInviteDate(blocked.createdAt) })}
                  </span>
                </span>
                <button
                  type='button'
                  disabled={removingDomain === blocked.domain}
                  onClick={() => onRemove(blocked.domain)}
                  class={dangerTextButtonClass}
                >
                  {t('blockedInboxDomainsSettings.remove')}
                </button>
              </li>
            ))}
          </ul>
        )}
      <form onSubmit={onSubmit} class='flex gap-2'>
        <input
          type='text'
          autocomplete='off'
          value={domain}
          onInput={(e: Event) => onDomainInput((e.target as HTMLInputElement).value)}
          aria-label={t('blockedInboxDomainsSettings.domainLabel')}
          placeholder='example.com'
          required
          class={inputClass}
        />
        <button type='submit' disabled={isAdding} class={secondaryButtonClass}>
          {isAdding ? t('blockedInboxDomainsSettings.adding') : t('blockedInboxDomainsSettings.add')}
        </button>
      </form>
      {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
    </div>
  </SettingsSection>
);

export const BlockedInboxDomainsSettingsSection = () => {
  const t = readTranslator(document);
  const [domains, setDomains] = useState<readonly BlockedInboxDomain[] | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [domain, setDomain] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [removingDomain, setRemovingDomain] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  const reload = async () => {
    try {
      setDomains(await fetchBlockedInboxDomains());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isAdding) return;
    setIsAdding(true);
    setErrorText(undefined);
    try {
      await addBlockedInboxDomain(domain);
      setDomain('');
      await reload();
    } catch (error) {
      setErrorText(t(failureKeys[classifyBlockedInboxDomainFailure(error)]));
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemove = async (target: string) => {
    if (removingDomain !== undefined) return;
    setRemovingDomain(target);
    setErrorText(undefined);
    try {
      await removeBlockedInboxDomain(target);
    } catch (error) {
      setErrorText(t(failureKeys[classifyBlockedInboxDomainFailure(error)]));
    } finally {
      setRemovingDomain(undefined);
    }
    await reload();
  };

  return (
    <BlockedInboxDomainsSettingsView
      t={t}
      domains={domains}
      loadFailed={loadFailed}
      domain={domain}
      isAdding={isAdding}
      removingDomain={removingDomain}
      errorText={errorText}
      onDomainInput={setDomain}
      onSubmit={handleSubmit}
      onRemove={handleRemove}
    />
  );
};
