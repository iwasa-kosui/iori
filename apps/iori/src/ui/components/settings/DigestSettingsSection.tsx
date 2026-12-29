import { useEffect, useState } from 'hono/jsx';

import type { Translator } from '../../../i18n/translator.ts';
import {
  addDigestTopic,
  changeDigestTopicEnabled,
  DELIVERY_HOURS,
  deliveryMinute,
  type DigestSubscriptionBody,
  type DigestTopicBody,
  fetchDigestSubscriptionOrThrow,
  fetchDigestTopicsOrThrow,
  formatDeliveryHour,
  type NewDigestTopic,
  saveDigestSubscription,
  timeZoneOptions,
} from '../../api/digestSettings.ts';
import { fetchInstanceSettingsOrThrow, readTranslator, supportedTimeZones } from '../../api/instanceSettings.ts';
import { Notice } from '../Notice.tsx';
import {
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../styles.ts';
import { hasChanges } from './hasChanges.ts';
import { rowListClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

type Props = Readonly<{
  t: Translator;
  localDeliveryMinute: number;
  subscription: DigestSubscriptionBody;
  isLoaded: boolean;
  isChanged: boolean;
  isTopicFormOpen: boolean;
  loadFailed: boolean;
  isSaving: boolean;
  savedMessage: string | undefined;
  errorText: string | undefined;
  instanceTimeZone: string | undefined;
  timeZones: readonly string[];
  topics: readonly DigestTopicBody[];
  topicsLoaded: boolean;
  topicsLoadFailed: boolean;
  busyTopicKey: string | undefined;
  topicErrorText: string | undefined;
  newTopic: NewDigestTopic;
  isAddingTopic: boolean;
  onChange: (subscription: DigestSubscriptionBody) => void;
  onSave: () => void;
  onToggleTopic: (topicKey: string, enabled: boolean) => void;
  onNewTopicChange: (topic: NewDigestTopic) => void;
  onAddTopic: () => void;
  onTopicFormToggle: (open: boolean) => void;
}>;

const emptySubscription: DigestSubscriptionBody = { enabled: false, deliveryHour: 6, timeZone: null };
const emptyNewTopic: NewDigestTopic = { name: '', description: '' };

const instanceTimeZoneLabel = (t: Translator, instanceTimeZone: string | undefined): string =>
  instanceTimeZone === undefined
    ? t('digestSettings.followInstanceTimeZone')
    : t('digestSettings.followInstanceTimeZoneWith', { timeZone: instanceTimeZone });

export const DigestSettingsView = (
  {
    t,
    localDeliveryMinute,
    subscription,
    isLoaded,
    isChanged,
    isTopicFormOpen,
    loadFailed,
    isSaving,
    savedMessage,
    errorText,
    instanceTimeZone,
    timeZones,
    topics,
    topicsLoaded,
    topicsLoadFailed,
    busyTopicKey,
    topicErrorText,
    newTopic,
    isAddingTopic,
    onChange,
    onSave,
    onToggleTopic,
    onNewTopicChange,
    onAddTopic,
    onTopicFormToggle,
  }: Props,
) => {
  const formDisabled = !isLoaded || isSaving;
  const topicFormDisabled = !topicsLoaded || isAddingTopic;
  const canAddTopic = newTopic.name.trim() !== '' && newTopic.description.trim() !== '';
  return (
    <SettingsSection id='digest' title={t('digestSettings.title')}>
      <div class={rowListClass}>
        <SettingRow label={t('digestSettings.enabled')} htmlFor='settings-digest-enabled'>
          <input
            id='settings-digest-enabled'
            type='checkbox'
            role='switch'
            checked={subscription.enabled}
            disabled={formDisabled}
            onChange={(e: Event) =>
              onChange({ ...subscription, enabled: (e.currentTarget as HTMLInputElement).checked })}
          />
        </SettingRow>
        <SettingRow label={t('digestSettings.deliveryHour')} htmlFor='settings-digest-hour' wide>
          <select
            id='settings-digest-hour'
            disabled={formDisabled}
            onChange={(e: Event) =>
              onChange({ ...subscription, deliveryHour: Number((e.currentTarget as HTMLSelectElement).value) })}
            class={inputClass}
          >
            {DELIVERY_HOURS.map((hour) => (
              <option key={hour} value={String(hour)} selected={hour === subscription.deliveryHour}>
                {formatDeliveryHour(hour, localDeliveryMinute)}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label={t('digestSettings.timeZone')} htmlFor='settings-digest-time-zone' wide>
          <select
            id='settings-digest-time-zone'
            disabled={formDisabled}
            onChange={(e: Event) => {
              const value = (e.currentTarget as HTMLSelectElement).value;
              onChange({ ...subscription, timeZone: value === '' ? null : value });
            }}
            class={inputClass}
          >
            <option value='' selected={subscription.timeZone === null}>
              {instanceTimeZoneLabel(t, instanceTimeZone)}
            </option>
            {timeZoneOptions(timeZones, subscription.timeZone).map((timeZone) => (
              <option key={timeZone} value={timeZone} selected={timeZone === subscription.timeZone}>
                {timeZone}
              </option>
            ))}
          </select>
        </SettingRow>
      </div>
      {loadFailed && <Notice tone='error'>{t('common.settingsLoadFailed')}</Notice>}
      {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
      {savedMessage !== undefined && <Notice tone='success'>{savedMessage}</Notice>}
      {isChanged && (
        <div class={sectionActionClass}>
          <button
            id='settings-digest-save'
            type='button'
            disabled={formDisabled}
            onClick={onSave}
            class={primaryButtonClass}
          >
            {isSaving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      )}
      <div class='mt-6 space-y-3'>
        <h3 class='text-sm font-bold text-ink'>{t('digestSettings.topicsTitle')}</h3>
        {topicsLoadFailed && <Notice tone='error'>{t('digestSettings.topicsLoadFailed')}</Notice>}
        {topicsLoaded && topics.length === 0 && <p class='text-sm text-muted'>{t('digestSettings.topicsEmpty')}</p>}
        {topics.length > 0 && (
          <ul class={`${rowListClass} border-b border-line`}>
            {topics.map((topic) => (
              <li key={topic.topicKey}>
                <label class='flex cursor-pointer items-center justify-between gap-6 py-3'>
                  <span class='min-w-0'>
                    <span class='block text-sm font-medium text-ink'>{topic.name}</span>
                    <span class={`${hintClass} block`}>{topic.description}</span>
                  </span>
                  <input
                    type='checkbox'
                    role='switch'
                    checked={topic.enabled}
                    disabled={busyTopicKey !== undefined}
                    onChange={(e: Event) =>
                      onToggleTopic(topic.topicKey, (e.currentTarget as HTMLInputElement).checked)}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
        {topicErrorText !== undefined && <Notice tone='error'>{topicErrorText}</Notice>}
        {isTopicFormOpen
          ? (
            <div class='space-y-4'>
              <div>
                <label for='settings-digest-topic-name' class={labelClass}>{t('digestSettings.topicName')}</label>
                <input
                  id='settings-digest-topic-name'
                  type='text'
                  value={newTopic.name}
                  disabled={topicFormDisabled}
                  onInput={(e: Event) => onNewTopicChange({ ...newTopic, name: (e.target as HTMLInputElement).value })}
                  class={inputClass}
                />
              </div>
              <div>
                <label for='settings-digest-topic-description' class={labelClass}>
                  {t('digestSettings.topicDescription')}
                </label>
                <textarea
                  id='settings-digest-topic-description'
                  value={newTopic.description}
                  rows={3}
                  disabled={topicFormDisabled}
                  onInput={(e: Event) =>
                    onNewTopicChange({ ...newTopic, description: (e.target as HTMLTextAreaElement).value })}
                  class={`${inputClass} resize-y`}
                />
              </div>
              <div class='flex justify-end gap-3'>
                <button type='button' class={textButtonClass} onClick={() => onTopicFormToggle(false)}>
                  キャンセル
                </button>
                <button
                  id='settings-digest-topic-add'
                  type='button'
                  disabled={topicFormDisabled || !canAddTopic}
                  onClick={onAddTopic}
                  class={primaryButtonClass}
                >
                  {isAddingTopic ? t('digestSettings.addingTopic') : t('digestSettings.addTopic')}
                </button>
              </div>
            </div>
          )
          : (
            <button
              type='button'
              disabled={!topicsLoaded}
              class={secondaryButtonClass}
              onClick={() => onTopicFormToggle(true)}
            >
              {t('digestSettings.addTopic')}
            </button>
          )}
      </div>
    </SettingsSection>
  );
};

export const DigestSettingsSection = () => {
  const t = readTranslator(document);
  const [subscription, setSubscription] = useState<DigestSubscriptionBody>(emptySubscription);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [instanceTimeZone, setInstanceTimeZone] = useState<string | undefined>(undefined);
  const [topics, setTopics] = useState<readonly DigestTopicBody[]>([]);
  const [topicsLoaded, setTopicsLoaded] = useState(false);
  const [topicsLoadFailed, setTopicsLoadFailed] = useState(false);
  const [busyTopicKey, setBusyTopicKey] = useState<string | undefined>(undefined);
  const [topicErrorText, setTopicErrorText] = useState<string | undefined>(undefined);
  const [newTopic, setNewTopic] = useState<NewDigestTopic>(emptyNewTopic);
  const [isAddingTopic, setIsAddingTopic] = useState(false);
  const [savedSubscription, setSavedSubscription] = useState<DigestSubscriptionBody>(emptySubscription);
  const [isTopicFormOpen, setIsTopicFormOpen] = useState(false);

  useEffect(() => {
    fetchDigestSubscriptionOrThrow().then(
      (loaded) => {
        setSubscription(loaded);
        setSavedSubscription(loaded);
        setIsLoaded(true);
      },
      () => setLoadFailed(true),
    );
    fetchDigestTopicsOrThrow().then(
      (loaded) => {
        setTopics(loaded);
        setTopicsLoaded(true);
      },
      () => setTopicsLoadFailed(true),
    );
    fetchInstanceSettingsOrThrow().then(
      (instance) => setInstanceTimeZone(instance.timeZone),
      () => setInstanceTimeZone(undefined),
    );
  }, []);

  const handleChange = (next: DigestSubscriptionBody) => {
    setSubscription(next);
    setSavedMessage(undefined);
    setErrorText(undefined);
  };

  const handleSave = async () => {
    if (isSaving || !isLoaded) return;
    setIsSaving(true);
    setSavedMessage(undefined);
    setErrorText(undefined);
    const outcome = await saveDigestSubscription(subscription, t);
    setIsSaving(false);
    if (outcome.ok) {
      setSubscription(outcome.value);
      setSavedSubscription(outcome.value);
      setSavedMessage(t('common.saved'));
    } else {
      setErrorText(outcome.message);
    }
  };

  const handleToggleTopic = async (topicKey: string, enabled: boolean) => {
    if (busyTopicKey !== undefined) return;
    setBusyTopicKey(topicKey);
    setTopicErrorText(undefined);
    const outcome = await changeDigestTopicEnabled(topicKey, enabled, t);
    setBusyTopicKey(undefined);
    if (outcome.ok) {
      setTopics((current) => current.map((topic) => topic.topicKey === topicKey ? outcome.value : topic));
    } else {
      setTopicErrorText(outcome.message);
      setTopics((current) => [...current]);
    }
  };

  const handleNewTopicChange = (next: NewDigestTopic) => {
    setNewTopic(next);
    setTopicErrorText(undefined);
  };

  const handleAddTopic = async () => {
    if (isAddingTopic || !topicsLoaded) return;
    setIsAddingTopic(true);
    setTopicErrorText(undefined);
    const outcome = await addDigestTopic(
      { name: newTopic.name.trim(), description: newTopic.description.trim() },
      t,
    );
    setIsAddingTopic(false);
    if (outcome.ok) {
      setTopics((current) => [...current, outcome.value]);
      setNewTopic(emptyNewTopic);
      setIsTopicFormOpen(false);
    } else {
      setTopicErrorText(outcome.message);
    }
  };

  const effectiveTimeZone = subscription.timeZone ?? instanceTimeZone ?? 'UTC';
  return (
    <DigestSettingsView
      t={t}
      localDeliveryMinute={deliveryMinute(effectiveTimeZone)}
      subscription={subscription}
      isLoaded={isLoaded}
      isChanged={isLoaded && hasChanges(savedSubscription, subscription)}
      isTopicFormOpen={isTopicFormOpen}
      onTopicFormToggle={setIsTopicFormOpen}
      loadFailed={loadFailed}
      isSaving={isSaving}
      savedMessage={savedMessage}
      errorText={errorText}
      instanceTimeZone={instanceTimeZone}
      timeZones={supportedTimeZones()}
      topics={topics}
      topicsLoaded={topicsLoaded}
      topicsLoadFailed={topicsLoadFailed}
      busyTopicKey={busyTopicKey}
      topicErrorText={topicErrorText}
      newTopic={newTopic}
      isAddingTopic={isAddingTopic}
      onChange={handleChange}
      onSave={handleSave}
      onToggleTopic={handleToggleTopic}
      onNewTopicChange={handleNewTopicChange}
      onAddTopic={handleAddTopic}
    />
  );
};
