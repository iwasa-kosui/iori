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
import { inputClass, primaryButtonClass, secondaryButtonClass, selectClass, textButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import type { AutoSaveNotice } from './autoSave.ts';
import { focusTitleIfLost } from './focus.ts';
import { rowPaddingClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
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
  topicErrorText: string | undefined;
  newTopic: NewDigestTopic;
  isAddingTopic: boolean;
  isTopicFormOpen: boolean;
  onChange: (subscription: DigestSubscriptionBody) => void;
  saveTopic: (topicKey: string, enabled: boolean) => Promise<boolean>;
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

// 切り替えの状態をトピックごとに持ち、続けて操作しても古い応答で上書きしない
const TopicRow = ({ topic, save }: Readonly<{ topic: DigestTopicBody; save: Props['saveTopic'] }>) => {
  const autoSave = useAutoSave(
    topic.enabled,
    (enabled) => save(topic.topicKey, enabled),
    (error) => (error as Error).message,
  );
  const id = `settings-digest-topic-${topic.topicKey}`;
  return (
    <SettingRow
      label={topic.name}
      htmlFor={id}
      hint={topic.description}
      status={autoSave.notice?.kind === 'error' && (
        <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{autoSave.notice.message}</Notice>
      )}
      inline
    >
      <input
        id={id}
        type='checkbox'
        role='switch'
        checked={autoSave.value}
        onChange={(e: Event) => autoSave.change((e.currentTarget as HTMLInputElement).checked)}
      />
    </SettingRow>
  );
};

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
    topicErrorText,
    newTopic,
    isAddingTopic,
    isTopicFormOpen,
    onChange,
    saveTopic,
    onNewTopicChange,
    onAddTopic,
    onTopicFormToggle,
  }: Props,
) => {
  const topicFormDisabled = !topicsLoaded || isAddingTopic;
  const canAddTopic = newTopic.name.trim() !== '' && newTopic.description.trim() !== '';
  return (
    <div>
      {loadFailed && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{t('common.settingsLoadFailed')}</Notice>}
      <SettingRow
        label={t('digestSettings.enabled')}
        htmlFor='settings-digest-enabled'
        status={notice?.kind === 'error' && (
          <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{notice.message}</Notice>
        )}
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
          <SettingRow label={t('digestSettings.deliveryHour')} htmlFor='settings-digest-hour'>
            <select
              id='settings-digest-hour'
              disabled={!isLoaded}
              onChange={(e: Event) =>
                onChange({ ...subscription, deliveryHour: Number((e.currentTarget as HTMLSelectElement).value) })}
              class={selectClass}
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
              class={`${selectClass} w-full !max-w-full`}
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
          <div class='pt-3'>
            <h3 class={`text-sm font-bold text-muted ${rowPaddingClass}`}>{t('digestSettings.topicsTitle')}</h3>
            {topicsLoadFailed && (
              <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{t('digestSettings.topicsLoadFailed')}</Notice>
            )}
            {topicsLoaded && topics.length === 0 && (
              <p class={`py-2 text-sm text-muted ${rowPaddingClass}`}>{t('digestSettings.topicsEmpty')}</p>
            )}
            {topics.length > 0 && (
              <ul>
                {topics.map((topic) => (
                  <li key={topic.topicKey}>
                    <TopicRow topic={topic} save={saveTopic} />
                  </li>
                ))}
              </ul>
            )}
            {topicErrorText !== undefined && (
              <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{topicErrorText}</Notice>
            )}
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
                <div class={`py-2 ${rowPaddingClass}`}>
                  <button
                    type='button'
                    disabled={!topicsLoaded}
                    class={secondaryButtonClass}
                    onClick={() => onTopicFormToggle(true)}
                  >
                    {t('digestSettings.addTopic')}
                  </button>
                </div>
              )}
          </div>
        </>
      )}
    </div>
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
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [instanceTimeZone, setInstanceTimeZone] = useState<string | undefined>(undefined);
  const [topics, setTopics] = useState<readonly DigestTopicBody[]>([]);
  const [topicsLoaded, setTopicsLoaded] = useState(false);
  const [topicsLoadFailed, setTopicsLoadFailed] = useState(false);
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

  const saveTopic = async (topicKey: string, enabled: boolean): Promise<boolean> => {
    const outcome = await changeDigestTopicEnabled(topicKey, enabled, t);
    if (!outcome.ok) throw new Error(outcome.message);
    setTopics((current) => current.map((topic) => topic.topicKey === topicKey ? outcome.value : topic));
    return outcome.value.enabled;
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
      showToast('保存しました');
      focusTitleIfLost();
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
      topicErrorText={topicErrorText}
      newTopic={newTopic}
      isAddingTopic={isAddingTopic}
      isTopicFormOpen={isTopicFormOpen}
      onChange={autoSave.change}
      saveTopic={saveTopic}
      onNewTopicChange={handleNewTopicChange}
      onAddTopic={handleAddTopic}
      onTopicFormToggle={setIsTopicFormOpen}
    />
  );
};
