import { useCallback, useEffect, useState } from 'hono/jsx';

import type { PlainMessageKey } from '../../../i18n/translator.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import {
  addRelay,
  deleteRelay,
  fetchRelaysOrThrow,
  type Relay,
  relayHost,
  type RelayOutcome,
  unsubscribeRelay,
} from '../../api/relays.ts';
import { Loading, Notice } from '../Notice.tsx';
import { dangerButtonClass, inputClass, secondaryButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { focusTitleIfLost, rememberFocus } from './focus.ts';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';

const statusKeys: Readonly<Record<string, PlainMessageKey>> = {
  accepted: 'relaysSettings.statusAccepted',
  unsubscribed: 'relaysSettings.statusUnsubscribed',
};

type Confirmation = Readonly<{ operation: 'unsubscribe' | 'delete'; relay: Relay }>;

export const RelaysSettingsSection = () => {
  const t = readTranslator(document);
  const [relays, setRelays] = useState<readonly Relay[] | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [relayUri, setRelayUri] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [confirming, setConfirming] = useState<Confirmation | undefined>(undefined);
  const [errorText, setErrorText] = useState('');

  const load = useCallback(async () => {
    try {
      setRelays(await fetchRelaysOrThrow());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, []);

  const operate = async (operation: () => Promise<RelayOutcome>, done: PlainMessageKey) => {
    const restoreFocus = rememberFocus();
    setErrorText('');
    setIsBusy(true);
    const outcome = await operation();
    if (outcome.ok) showToast(t(done));
    else setErrorText(outcome.message);
    await load();
    setIsBusy(false);
    notifySettingsChanged();
    restoreFocus();
    focusTitleIfLost();
    return outcome;
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isBusy) return;
    setIsAdding(true);
    const outcome = await operate(() => addRelay(relayUri), 'relaysSettings.requested');
    setIsAdding(false);
    if (outcome.ok) setRelayUri('');
  };

  const handleConfirm = ({ operation, relay }: Confirmation) => {
    setConfirming(undefined);
    void (operation === 'unsubscribe'
      ? operate(() => unsubscribeRelay(relay.relayId), 'relaysSettings.unsubscribed')
      : operate(() => deleteRelay(relay.relayId), 'relaysSettings.deleted'));
  };

  return (
    <div>
      {relays === undefined
        ? loadFailed
          ? <Notice tone='error' class={`py-3 ${rowPaddingClass}`}>{t('relaysSettings.loadFailed')}</Notice>
          : <Loading />
        : relays.length === 0
        ? <p class={`py-3 text-sm text-muted ${rowPaddingClass}`}>{t('relaysSettings.empty')}</p>
        : (
          <ul>
            {relays.map((relay) => (
              <li key={relay.relayId}>
                <SettingRow
                  label={relayHost(relay)}
                  hint={t(statusKeys[relay.status] ?? 'relaysSettings.statusPending')}
                >
                  {relay.status === 'unsubscribed'
                    ? (
                      <div class='flex flex-wrap gap-2'>
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() =>
                            void operate(() => unsubscribeRelay(relay.relayId), 'relaysSettings.unsubscribeResent')}
                          aria-label={t('relaysSettings.resendUnsubscribeLabel', { host: relayHost(relay) })}
                          class={secondaryButtonClass}
                        >
                          {t('relaysSettings.resendUnsubscribe')}
                        </button>
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() => void operate(() => addRelay(relay.actorUri), 'relaysSettings.requested')}
                          aria-label={t('relaysSettings.resubscribeLabel', { host: relayHost(relay) })}
                          class={secondaryButtonClass}
                        >
                          {t('relaysSettings.resubscribe')}
                        </button>
                        <button
                          type='button'
                          disabled={isBusy}
                          onClick={() => setConfirming({ operation: 'delete', relay })}
                          aria-label={t('relaysSettings.deleteLabel', { host: relayHost(relay) })}
                          class={dangerButtonClass}
                        >
                          {t('relaysSettings.delete')}
                        </button>
                      </div>
                    )
                    : (
                      <button
                        type='button'
                        disabled={isBusy}
                        onClick={() => setConfirming({ operation: 'unsubscribe', relay })}
                        aria-label={t('relaysSettings.unsubscribeLabel', { host: relayHost(relay) })}
                        class={dangerButtonClass}
                      >
                        {t('relaysSettings.unsubscribe')}
                      </button>
                    )}
                </SettingRow>
              </li>
            ))}
          </ul>
        )}
      <form onSubmit={handleSubmit} class={`flex gap-2 py-2 ${rowPaddingClass}`}>
        <input
          type='url'
          value={relayUri}
          onInput={(e: Event) => setRelayUri((e.target as HTMLInputElement).value)}
          placeholder='https://relay.example.com/actor'
          aria-label={t('relaysSettings.actorUri')}
          required
          class={inputClass}
        />
        <button type='submit' disabled={isBusy} class={secondaryButtonClass}>
          {isAdding ? t('relaysSettings.adding') : t('relaysSettings.add')}
        </button>
      </form>
      {errorText && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{errorText}</Notice>}
      {confirming && (
        <ConfirmDialog
          title={t(`relaysSettings.${confirming.operation}Title`, { host: relayHost(confirming.relay) })}
          confirmLabel={t(`relaysSettings.${confirming.operation}`)}
          tone='danger'
          onConfirm={() => handleConfirm(confirming)}
          onCancel={() => setConfirming(undefined)}
        >
          {t(`relaysSettings.${confirming.operation}Description`)}
        </ConfirmDialog>
      )}
    </div>
  );
};
