import { useCallback, useEffect, useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { addRelay, fetchRelaysOrThrow, type Relay, relayHost } from '../../api/relays.ts';
import { Loading, Notice } from '../Notice.tsx';
import { inputClass, secondaryButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { rememberFocus } from './focus.ts';
import { rowPaddingClass, SettingRow } from './SettingRow.tsx';
import { notifySettingsChanged } from './settingsChanged.ts';

export const RelaysSettingsSection = () => {
  const t = readTranslator(document);
  const [relays, setRelays] = useState<readonly Relay[] | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [relayUri, setRelayUri] = useState('');
  const [isSubscribing, setIsSubscribing] = useState(false);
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

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isSubscribing) return;
    const restoreFocus = rememberFocus();
    setErrorText('');
    setIsSubscribing(true);
    const outcome = await addRelay(relayUri);
    setIsSubscribing(false);
    restoreFocus();
    if (outcome.ok) {
      setRelayUri('');
      showToast(t('relaysSettings.requested'));
      await load();
      notifySettingsChanged();
    } else {
      setErrorText(outcome.message);
    }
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
                <SettingRow label={relayHost(relay)}>
                  <span class='text-sm text-muted'>
                    {relay.status === 'accepted'
                      ? t('relaysSettings.statusAccepted')
                      : t('relaysSettings.statusPending')}
                  </span>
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
        <button type='submit' disabled={isSubscribing} class={secondaryButtonClass}>
          {isSubscribing ? t('relaysSettings.adding') : t('relaysSettings.add')}
        </button>
      </form>
      {errorText && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{errorText}</Notice>}
    </div>
  );
};
