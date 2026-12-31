import { useEffect, useState } from 'hono/jsx';

import {
  type ActorPluginBody,
  deleteActorPluginSecret,
  fetchActorPlugins,
  fetchActorPluginSecrets,
  fetchActorPluginSettings,
  isUnauthorizedError,
  saveActorPluginSecret,
  saveActorPluginSettings,
  setActorPluginEnabled,
} from '../../api/mastodonClient.ts';
import { leaveForSignIn } from '../../router/shownData.ts';
import { Notice } from '../Notice.tsx';
import { textButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { rememberFocus } from './focus.ts';
import { describePluginCapabilities } from './pluginCapabilities.ts';
import { PluginActorSecretsEditor } from './PluginCredentials.tsx';
import { PluginSettingsEditor } from './PluginSettingsForm.tsx';
import { rowPaddingClass } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

type Props = Readonly<{
  plugins: readonly ActorPluginBody[] | undefined;
  loadFailed: boolean;
  togglingIds: readonly string[];
  openSettingsIds: readonly string[];
  errorText: string | undefined;
  onToggle: (plugin: ActorPluginBody) => void;
  onToggleSettings: (plugin: ActorPluginBody) => void;
  onSettingsSaved: () => void;
}>;

export const PluginsSettingsView = (
  { plugins, loadFailed, togglingIds, openSettingsIds, errorText, onToggle, onToggleSettings, onSettingsSaved }: Props,
) => {
  if (plugins === undefined && !loadFailed) return null;
  if (plugins !== undefined && plugins.length === 0) return null;
  return (
    <SettingsSection id='plugins'>
      <div class={`space-y-3 ${rowPaddingClass}`}>
        {loadFailed && <Notice tone='error'>プラグインを読み込めませんでした</Notice>}
        {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
        <ul class='space-y-2'>
          {(plugins ?? []).map((plugin) => (
            <li key={plugin.id} class='space-y-1 py-3'>
              <label class='flex min-h-9 cursor-pointer items-center justify-between gap-6 text-sm font-medium text-ink touch:min-h-11'>
                <span class='min-w-0 break-all'>{plugin.id}</span>
                <input
                  type='checkbox'
                  role='switch'
                  checked={plugin.enabled}
                  disabled={togglingIds.includes(plugin.id)}
                  onChange={() => onToggle(plugin)}
                />
              </label>
              {describePluginCapabilities(plugin.capabilities) !== undefined && (
                <span class='block text-xs text-muted'>
                  {describePluginCapabilities(plugin.capabilities)}
                </span>
              )}
              {plugin.hasActorSettings && !plugin.actorSettingsValid && (
                <span class='block text-xs text-danger'>
                  設定が検証に通らないため、このアカウントではプラグインが止まっています
                </span>
              )}
              {(plugin.hasActorSettings || plugin.hasActorSecrets) && (
                <button
                  type='button'
                  aria-expanded={openSettingsIds.includes(plugin.id)}
                  onClick={() => onToggleSettings(plugin)}
                  class={textButtonClass}
                >
                  設定
                </button>
              )}
              {plugin.hasActorSettings && openSettingsIds.includes(plugin.id) && (
                <div class='pt-2'>
                  <PluginSettingsEditor
                    idPrefix={`plugin-actor-${plugin.id}`}
                    load={() => fetchActorPluginSettings(plugin.id)}
                    save={(values) => saveActorPluginSettings(plugin.id, values)}
                    onSaved={onSettingsSaved}
                  />
                </div>
              )}
              {plugin.hasActorSecrets && openSettingsIds.includes(plugin.id) && (
                <div class='pt-3'>
                  <PluginActorSecretsEditor
                    idPrefix={`plugin-actor-secret-${plugin.id}`}
                    load={() => fetchActorPluginSecrets(plugin.id)}
                    save={(name, value) => saveActorPluginSecret(plugin.id, name, value)}
                    remove={(name) => deleteActorPluginSecret(plugin.id, name)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </SettingsSection>
  );
};

export const PluginsSettingsSection = () => {
  const [plugins, setPlugins] = useState<readonly ActorPluginBody[] | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [togglingIds, setTogglingIds] = useState<readonly string[]>([]);
  const [openSettingsIds, setOpenSettingsIds] = useState<readonly string[]>([]);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchActorPlugins().then(setPlugins, (error) => {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  const handleToggleSettings = (plugin: ActorPluginBody) =>
    setOpenSettingsIds((ids) => ids.includes(plugin.id) ? ids.filter((id) => id !== plugin.id) : [...ids, plugin.id]);

  const handleSettingsSaved = () => {
    fetchActorPlugins().then(setPlugins, (error) => {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setErrorText(error instanceof Error ? error.message : String(error));
    });
  };

  const handleToggle = async (plugin: ActorPluginBody) => {
    if (togglingIds.includes(plugin.id)) return;
    const restoreFocus = rememberFocus();
    const setEnabled = (enabled: boolean) =>
      setPlugins((current) => current?.map((item) => item.id === plugin.id ? { ...item, enabled } : item));
    setTogglingIds((ids) => [...ids, plugin.id]);
    setErrorText(undefined);
    // 先に画面へ反映して、失敗したら元の値に戻す
    setEnabled(!plugin.enabled);
    try {
      const saved = await setActorPluginEnabled(plugin.id, !plugin.enabled);
      setEnabled(saved.enabled);
      showToast('保存しました');
    } catch (error) {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setEnabled(plugin.enabled);
      setErrorText(error instanceof Error ? error.message : String(error));
    } finally {
      restoreFocus();
      setTogglingIds((ids) => ids.filter((id) => id !== plugin.id));
    }
  };

  return (
    <PluginsSettingsView
      plugins={plugins}
      loadFailed={loadFailed}
      togglingIds={togglingIds}
      openSettingsIds={openSettingsIds}
      errorText={errorText}
      onToggle={handleToggle}
      onToggleSettings={handleToggleSettings}
      onSettingsSaved={handleSettingsSaved}
    />
  );
};
