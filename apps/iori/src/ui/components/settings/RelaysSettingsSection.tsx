import { useCallback, useEffect, useState } from 'hono/jsx';

import { readTranslator } from '../../api/instanceSettings.ts';
import { addRelay, fetchRelaysOrThrow, type Relay, relayHost } from '../../api/relays.ts';
import { Notice } from '../Notice.tsx';
import { hintClass, inputClass, secondaryButtonClass } from '../styles.ts';
import { SettingsSection } from './SettingsSection.tsx';

type Props = Readonly<{
  relays: readonly Relay[] | undefined;
  loadFailed: boolean;
  relayUri: string;
  isSubscribing: boolean;
  errorText: string;
  isRequested: boolean;
  onUriInput: (value: string) => void;
  onSubmit: (e: Event) => void;
}>;

export const RelaysSettingsView = (
  { relays, loadFailed, relayUri, isSubscribing, errorText, isRequested, onUriInput, onSubmit }: Props,
) => {
  const t = readTranslator(document);
  return (
    <SettingsSection id='relays' title={t('relaysSettings.title')}>
      <div class='space-y-3'>
        {relays === undefined
          ? (
            <p class='text-sm text-muted'>
              {loadFailed ? t('relaysSettings.loadFailed') : t('common.loading')}
            </p>
          )
          : relays.length === 0
          ? <p class='text-sm text-muted'>{t('relaysSettings.empty')}</p>
          : (
            <ul class='divide-y divide-line border-b border-line'>
              {relays.map((relay) => (
                <li key={relay.relayId} class='flex items-center justify-between gap-3 py-3 text-sm text-ink'>
                  <span class='min-w-0 break-all'>{relayHost(relay)}</span>
                  <span class={`${hintClass} flex-shrink-0`}>
                    {relay.status === 'accepted'
                      ? t('relaysSettings.statusAccepted')
                      : t('relaysSettings.statusPending')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        <form onSubmit={onSubmit} class='flex gap-2'>
          <input
            type='url'
            value={relayUri}
            onInput={(e: Event) => onUriInput((e.target as HTMLInputElement).value)}
            placeholder='https://relay.example.com/actor'
            aria-label={t('relaysSettings.actorUri')}
            required
            class={inputClass}
          />
          <button type='submit' disabled={isSubscribing} class={secondaryButtonClass}>
            {isSubscribing ? t('relaysSettings.adding') : t('relaysSettings.add')}
          </button>
        </form>
        {errorText && <Notice tone='error'>{errorText}</Notice>}
        {isRequested && <Notice tone='success'>{t('relaysSettings.requested')}</Notice>}
      </div>
    </SettingsSection>
  );
};

export const RelaysSettingsSection = () => {
  const [relays, setRelays] = useState<readonly Relay[] | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [relayUri, setRelayUri] = useState('');
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [isRequested, setIsRequested] = useState(false);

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
    setErrorText('');
    setIsRequested(false);
    setIsSubscribing(true);
    const outcome = await addRelay(relayUri);
    setIsSubscribing(false);
    if (outcome.ok) {
      setIsRequested(true);
      setRelayUri('');
      await load();
    } else {
      setErrorText(outcome.message);
    }
  };

  return (
    <RelaysSettingsView
      relays={relays}
      loadFailed={loadFailed}
      relayUri={relayUri}
      isSubscribing={isSubscribing}
      errorText={errorText}
      isRequested={isRequested}
      onUriInput={setRelayUri}
      onSubmit={handleSubmit}
    />
  );
};
