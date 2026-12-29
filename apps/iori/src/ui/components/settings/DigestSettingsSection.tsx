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
import { inputClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from '../styles.ts';
import type { AutoSaveNotice } from './autoSave.ts';
import { sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import { useAutoSave } from './useAutoSave.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

type Props = Readonly<{
  t: Translator;
  localDeliveryMinute: number;
  subscription: DigestSubscriptionBody;
  isLoaded: boolean;
  loadFailed: boolean;
  notice: AutoSaveNotice | undefined;
  instanceTimeZone: string | undefined;
  timeZones: readonly string[];
  topics: readonly DigestTopicBody[];
  topicsLoaded: boolean;
  topicsLoadFailed: boolean;
  busyTopicKey: string | undefined;
  savedTopicKey: string | undefined;
  topicErrorText: string | undefined;
  newTopic: NewDigestTopic;
  isAddingTopic: boolean;
  isTopicFormOpen: boolean;
  onChange: (subscription: DigestSubscriptionBody) => void;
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
    loadFailed,
    notice,
    instanceTimeZone,
    timeZones,
    topics,
    topicsLoaded,
    topicsLoadFailed,
    busyTopicKey,
    savedTopicKey,
    topicErrorText,
    newTopic,
    isAddingTopic,
    isTopicFormOpen,
    onChange,
    onToggleTopic,
    onNewTopicChange,
    onAddTopic,
    onTopicFormToggle,
  }: Props,
) => {
  const topicFormDisabled = !topicsLoaded || isAddingTopic;
  const canAddTopic = newTopic.name.trim() !== '' && newTopic.description.trim() !== '';
  return (
    <SettingsSection id='digest' title={t('digestSettings.title')}>
      {loadFailed && <Notice tone='error'>{t('common.settingsLoadFailed')}</Notice>}
      <SettingRow
        label={t('digestSettings.enabled')}
        htmlFor='settings-digest-enabled'
        status={notice?.kind === 'error' && <Notice tone='error'>{notice.message}</Notice>}
        inline
      >
        <input
          id='settings-digest-enabled'
          type='checkbox'
          role='switch'
          checked={subscription.enabled}
          disabled={!isLoaded}
          onChange={(e: Event) => onChange({ ...subscription, enabled: (e.currentTarget as HTMLInputElement).checked })}
        />
      </SettingRow>
      {subscription.enabled && (
        <>
          <SettingRow label={t('digestSettings.deliveryHour')} htmlFor='settings-digest-hour' wide>
            <select
              id='settings-digest-hour'
              disabled={!isLoaded}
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
              disabled={!isLoaded}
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
          <div class='space-y-2 pt-6'>
            <h2 class='text-sm font-bold text-ink'>{t('digestSettings.topicsTitle')}</h2>
            {topicsLoadFailed && <Notice tone='error'>{t('digestSettings.topicsLoadFailed')}</Notice>}
            {topicsLoaded && topics.length === 0 && <p class='text-sm text-muted'>{t('digestSettings.topicsEmpty')}</p>}
            {topics.length > 0 && (
              <ul>
                {topics.map((topic) => (
                  <li key={topic.topicKey}>
                    <SettingRow
                      label={topic.name}
                      htmlFor={`settings-digest-topic-${topic.topicKey}`}
                      hint={topic.description}
                      status={
                        <span role='status' class='block text-xs text-muted'>
                          {savedTopicKey === topic.topicKey ? '保存しました' : ''}
                        </span>
                      }
                      inline
                    >
                      <input
                        id={`settings-digest-topic-${topic.topicKey}`}
                        type='checkbox'
                        role='switch'
                        checked={topic.enabled}
                        disabled={busyTopicKey !== undefined}
                        onChange={(e: Event) =>
                          onToggleTopic(topic.topicKey, (e.currentTarget as HTMLInputElement).checked)}
                      />
                    </SettingRow>
                  </li>
                ))}
              </ul>
            )}
            {topicErrorText !== undefined && <Notice tone='error'>{topicErrorText}</Notice>}
            {isTopicFormOpen
              ? (
                <div>
                  <SettingRow label={t('digestSettings.topicName')} htmlFor='settings-digest-topic-name' wide>
                    <input
                      id='settings-digest-topic-name'
                      type='text'
                      value={newTopic.name}
                      disabled={topicFormDisabled}
                      onInput={(e: Event) =>
                        onNewTopicChange({ ...newTopic, name: (e.target as HTMLInputElement).value })}
                      class={inputClass}
                    />
                  </SettingRow>
                  <SettingRow
                    label={t('digestSettings.topicDescription')}
                    htmlFor='settings-digest-topic-description'
                    stacked
                  >
                    <textarea
                      id='settings-digest-topic-description'
                      value={newTopic.description}
                      rows={3}
                      disabled={topicFormDisabled}
                      onInput={(e: Event) =>
                        onNewTopicChange({ ...newTopic, description: (e.target as HTMLTextAreaElement).value })}
                      class={`${inputClass} resize-y`}
                    />
                  </SettingRow>
                  <div class={sectionActionClass}>
                    <button
                      id='settings-digest-topic-add'
                      type='button'
                      disabled={topicFormDisabled || !canAddTopic}
                      onClick={onAddTopic}
                      class={primaryButtonClass}
                    >
                      {isAddingTopic ? t('digestSettings.addingTopic') : t('digestSettings.addTopic')}
                    </button>
                    <button type='button' class={textButtonClass} onClick={() => onTopicFormToggle(false)}>
                      キャンセル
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
        </>
      )}
    </SettingsSection>
  );
};

const saveSubscription = (t: Translator) => async (next: DigestSubscriptionBody): Promise<DigestSubscriptionBody> => {
  const outcome = await saveDigestSubscription(next, t);
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.value;
};

export const DigestSettingsSection = () => {
  const t = readTranslator(document);
  const autoSave = useAutoSave(emptySubscription, saveSubscription(t), (error) => (error as Error).message);
  const subscription = autoSave.value;
  const [savedTopicKey, setSavedTopicKey] = useState<string | undefined>(undefined);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [instanceTimeZone, setInstanceTimeZone] = useState<string | undefined>(undefined);
  const [topics, setTopics] = useState<readonly DigestTopicBody[]>([]);
  const [topicsLoaded, setTopicsLoaded] = useState(false);
  const [topicsLoadFailed, setTopicsLoadFailed] = useState(false);
  const [busyTopicKey, setBusyTopicKey] = useState<string | undefined>(undefined);
  const [topicErrorText, setTopicErrorText] = useState<string | undefined>(undefined);
  const [newTopic, setNewTopic] = useState<NewDigestTopic>(emptyNewTopic);
  const [isAddingTopic, setIsAddingTopic] = useState(false);
  const [isTopicFormOpen, setIsTopicFormOpen] = useState(false);

  useEffect(() => {
    fetchDigestSubscriptionOrThrow().then(
      (loaded) => {
        autoSave.load(loaded);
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

  const handleToggleTopic = async (topicKey: string, enabled: boolean) => {
    if (busyTopicKey !== undefined) return;
    setBusyTopicKey(topicKey);
    setSavedTopicKey(undefined);
    setTopicErrorText(undefined);
    const outcome = await changeDigestTopicEnabled(topicKey, enabled, t);
    setBusyTopicKey(undefined);
    if (outcome.ok) {
      setTopics((current) => current.map((topic) => topic.topicKey === topicKey ? outcome.value : topic));
      setSavedTopicKey(topicKey);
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

  useUnsavedWarning(isTopicFormOpen && (newTopic.name !== '' || newTopic.description !== ''));

  const effectiveTimeZone = subscription.timeZone ?? instanceTimeZone ?? 'UTC';
  return (
    <DigestSettingsView
      t={t}
      localDeliveryMinute={deliveryMinute(effectiveTimeZone)}
      subscription={subscription}
      isLoaded={isLoaded}
      loadFailed={loadFailed}
      notice={autoSave.notice}
      instanceTimeZone={instanceTimeZone}
      timeZones={supportedTimeZones()}
      topics={topics}
      topicsLoaded={topicsLoaded}
      topicsLoadFailed={topicsLoadFailed}
      busyTopicKey={busyTopicKey}
      savedTopicKey={savedTopicKey}
      topicErrorText={topicErrorText}
      newTopic={newTopic}
      isAddingTopic={isAddingTopic}
      isTopicFormOpen={isTopicFormOpen}
      onChange={autoSave.change}
      onToggleTopic={handleToggleTopic}
      onNewTopicChange={handleNewTopicChange}
      onAddTopic={handleAddTopic}
      onTopicFormToggle={setIsTopicFormOpen}
    />
  );
};
