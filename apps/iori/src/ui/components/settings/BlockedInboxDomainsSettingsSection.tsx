import { useEffect, useState } from 'hono/jsx';

import type { PlainMessageKey, Translator } from '../../../i18n/translator.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import {
  addBlockedInboxDomain,
  type BlockedInboxDomain,
  fetchBlockedInboxDomains,
  removeBlockedInboxDomain,
} from '../../api/mastodonClient.ts';
import { Loading, Notice } from '../Notice.tsx';
import { dangerButtonClass, hintClass, inputClass, secondaryButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { type BlockedInboxDomainFailure, classifyBlockedInboxDomainFailure } from './blockedInboxDomainFailure.ts';
import { focusTitleIfLost, rememberFocus } from './focus.ts';
import { formatInviteDate } from './registrationInvites.ts';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';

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
  <div>
    <form onSubmit={onSubmit} class={`flex gap-2 py-2 ${rowPaddingClass}`}>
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
    {errorText !== undefined && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{errorText}</Notice>}
    {domains === undefined
      ? loadFailed
        ? (
          <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>
            {t('blockedInboxDomainsSettings.loadFailed')}
          </Notice>
        )
        : <Loading />
      : domains.length === 0
      ? <p class={`py-2 text-sm text-muted ${rowPaddingClass}`}>{t('blockedInboxDomainsSettings.empty')}</p>
      : (
        <ul>
          {domains.map((blocked) => (
            <li key={blocked.domain}>
              <SettingRow
                label={blocked.domain}
                hint={t('blockedInboxDomainsSettings.addedAt', { date: formatInviteDate(blocked.createdAt) })}
              >
                <button
                  type='button'
                  disabled={removingDomain === blocked.domain}
                  onClick={() => onRemove(blocked.domain)}
                  aria-label={`${blocked.domain}を${t('blockedInboxDomainsSettings.remove')}`}
                  class={dangerButtonClass}
                >
                  {t('blockedInboxDomainsSettings.remove')}
                </button>
              </SettingRow>
            </li>
          ))}
        </ul>
      )}
    <p class={`py-2 ${hintClass} ${rowPaddingClass}`}>{t('blockedInboxDomainsSettings.description')}</p>
  </div>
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
    const restoreFocus = rememberFocus();
    setIsAdding(true);
    setErrorText(undefined);
    try {
      await addBlockedInboxDomain(domain);
      setDomain('');
      showToast('保存しました');
      await reload();
      notifySettingsChanged();
    } catch (error) {
      setErrorText(t(failureKeys[classifyBlockedInboxDomainFailure(error)]));
    } finally {
      setIsAdding(false);
      restoreFocus();
    }
  };

  const handleRemove = async (target: string) => {
    if (removingDomain !== undefined) return;
    setRemovingDomain(target);
    setErrorText(undefined);
    try {
      await removeBlockedInboxDomain(target);
      showToast('保存しました');
    } catch (error) {
      setErrorText(t(failureKeys[classifyBlockedInboxDomainFailure(error)]));
    } finally {
      setRemovingDomain(undefined);
    }
    await reload();
    notifySettingsChanged();
    focusTitleIfLost();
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
