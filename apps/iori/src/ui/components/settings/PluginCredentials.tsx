import { useEffect, useState } from 'hono/jsx';

import {
  type ActorPluginSecretBody,
  type ActorPluginSecretsOutcome,
  type InstancePluginSecretBody,
  isUnauthorizedError,
  type PluginSecretsProblem,
} from '../../api/mastodonClient.ts';
import { leaveForSignIn } from '../../router/shownData.ts';
import { dangerTextButtonClass, inputClass, primaryButtonClass } from '../styles.ts';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

const MAX_SECRET_LENGTH = 4096;

export const secretsProblemText = (problem: PluginSecretsProblem): string =>
  problem === 'unavailable'
    ? 'サーバーの暗号鍵が設定されていないため、秘密値を保存できません'
    : `値は 1 文字以上 ${MAX_SECRET_LENGTH} 文字以下で入力します`;

const statusText = (isSet: boolean): string => isSet ? '設定済み' : '未設定';

type ActorViewProps = Readonly<{
  idPrefix: string;
  secrets: readonly ActorPluginSecretBody[] | undefined;
  drafts: Readonly<Record<string, string>>;
  busyName: string | undefined;
  problem: PluginSecretsProblem | undefined;
  errorText: string | undefined;
  onDraft: (name: string, value: string) => void;
  onSave: (name: string) => void;
  onRemove: (name: string) => void;
}>;

export const PluginActorSecretsView = (
  { idPrefix, secrets, drafts, busyName, problem, errorText, onDraft, onSave, onRemove }: ActorViewProps,
) => {
  if (secrets === undefined && problem === undefined && errorText === undefined) return null;
  return (
    <div class='space-y-3'>
      <p class='text-sm font-medium text-ink'>秘密値</p>
      {problem !== undefined && <p role='alert' class='text-sm text-danger'>{secretsProblemText(problem)}</p>}
      {errorText !== undefined && <p role='alert' class='text-sm text-danger'>{errorText}</p>}
      <ul class='space-y-3'>
        {(secrets ?? []).map((secret) => {
          const id = `${idPrefix}-${secret.name}`;
          const draft = drafts[secret.name] ?? '';
          const isBusy = busyName === secret.name;
          return (
            <li key={secret.name} class='space-y-1'>
              <label for={id} class='flex items-center gap-2 text-sm text-ink'>
                <span>{secret.name}</span>
                <span class='text-xs text-muted'>{statusText(secret.isSet)}</span>
              </label>
              <input
                id={id}
                type='password'
                autocomplete='off'
                value={draft}
                maxLength={MAX_SECRET_LENGTH}
                onInput={(e: Event) => onDraft(secret.name, (e.target as HTMLInputElement).value)}
                class={inputClass}
              />
              <div class='flex items-center justify-end gap-2'>
                {secret.isSet && (
                  <button
                    type='button'
                    disabled={busyName !== undefined}
                    onClick={() => onRemove(secret.name)}
                    class={dangerTextButtonClass}
                  >
                    削除
                  </button>
                )}
                {draft !== '' && (
                  <button
                    type='button'
                    disabled={busyName !== undefined}
                    onClick={() => onSave(secret.name)}
                    class={primaryButtonClass}
                  >
                    {isBusy ? '保存中...' : '保存'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

type ActorEditorProps = Readonly<{
  idPrefix: string;
  load: () => Promise<ActorPluginSecretsOutcome>;
  save: (name: string, value: string) => Promise<ActorPluginSecretsOutcome>;
  remove: (name: string) => Promise<ActorPluginSecretsOutcome>;
}>;

const withoutDraft = (drafts: Readonly<Record<string, string>>, name: string): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name));

export const PluginActorSecretsEditor = ({ idPrefix, load, save, remove }: ActorEditorProps) => {
  const [secrets, setSecrets] = useState<readonly ActorPluginSecretBody[] | undefined>(undefined);
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [busyName, setBusyName] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<PluginSecretsProblem | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  useUnsavedWarning(Object.values(drafts).some((value) => value !== ''));

  useEffect(() => {
    load().then((outcome) => {
      if (outcome.ok) setSecrets(outcome.secrets);
      else setProblem(outcome.problem);
    }, (error) => {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  const handleDraft = (name: string, value: string) => {
    setDrafts((current) => ({ ...current, [name]: value }));
    setProblem(undefined);
    setErrorText(undefined);
  };

  const run = async (name: string, action: () => Promise<ActorPluginSecretsOutcome>) => {
    if (busyName !== undefined) return;
    setBusyName(name);
    setProblem(undefined);
    setErrorText(undefined);
    try {
      const outcome = await action();
      if (outcome.ok) {
        setSecrets(outcome.secrets);
        setDrafts((current) => withoutDraft(current, name));
      } else {
        setProblem(outcome.problem);
      }
    } catch (error) {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setErrorText(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyName(undefined);
    }
  };

  if (loadFailed) {
    return <p role='alert' class='text-sm text-danger'>秘密値を読み込めませんでした</p>;
  }
  return (
    <PluginActorSecretsView
      idPrefix={idPrefix}
      secrets={secrets}
      drafts={drafts}
      busyName={busyName}
      problem={problem}
      errorText={errorText}
      onDraft={handleDraft}
      onSave={(name) => run(name, () => save(name, drafts[name] ?? ''))}
      onRemove={(name) => run(name, () => remove(name))}
    />
  );
};

type InstanceViewProps = Readonly<{
  secrets: readonly InstancePluginSecretBody[] | undefined;
}>;

export const PluginInstanceSecretsView = ({ secrets }: InstanceViewProps) => {
  if (secrets === undefined) return null;
  return (
    <div class='space-y-2'>
      <p class='text-sm font-medium text-ink'>秘密値</p>
      <ul class='space-y-2'>
        {secrets.map((secret) => (
          <li key={secret.name} class='space-y-0.5'>
            <div class='flex items-center gap-2 text-sm text-ink'>
              <span>{secret.name}</span>
              <span class='text-xs text-muted'>{statusText(secret.isSet)}</span>
            </div>
            <code class='block text-xs text-muted'>{secret.envName}</code>
            {!secret.isSet && (
              <span class='block text-xs text-muted'>
                運用者が Worker の secret にこの名前で値を設定します
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

type InstancePanelProps = Readonly<{
  load: () => Promise<readonly InstancePluginSecretBody[]>;
}>;

export const PluginInstanceSecretsPanel = ({ load }: InstancePanelProps) => {
  const [secrets, setSecrets] = useState<readonly InstancePluginSecretBody[] | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    load().then(setSecrets, (error) => {
      if (isUnauthorizedError(error)) {
        leaveForSignIn();
        return;
      }
      setLoadFailed(true);
    });
  }, []);

  if (loadFailed) {
    return <p role='alert' class='text-sm text-danger'>秘密値を読み込めませんでした</p>;
  }
  return <PluginInstanceSecretsView secrets={secrets} />;
};
