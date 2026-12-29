import { useEffect, useState } from 'hono/jsx';

import type { PlainMessageKey, Translator } from '../../../i18n/translator.ts';
import { readTranslator } from '../../api/instanceSettings.ts';
import {
  createAccountByAdmin,
  fetchInvites,
  fetchRegistrationMode,
  issueInvite,
  type RegistrationInvite,
  type RegistrationMode,
  revokeInvite,
  saveRegistrationMode,
} from '../../api/mastodonClient.ts';
import { Notice } from '../Notice.tsx';
import { SegmentedRadio } from '../Segmented.tsx';
import {
  dangerTextButtonClass,
  hintClass,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../styles.ts';
import { type AccountCreationFailure, classifyAccountCreationFailure } from './accountCreationFailure.ts';
import { hasChanges } from './hasChanges.ts';
import {
  canRevokeInvite,
  classifyInviteFailure,
  formatInviteDate,
  type InviteFailure,
  inviteStatusLabel,
  shouldNoteInviteUnavailable,
} from './registrationInvites.ts';
import { rowListClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';

const registrationModes: readonly Readonly<{ value: RegistrationMode; label: PlainMessageKey }>[] = [
  { value: 'invite', label: 'registrationSettings.modeInvite' },
  { value: 'admin_created', label: 'registrationSettings.modeAdminCreated' },
  { value: 'open', label: 'registrationSettings.modeOpen' },
];

const accountCreationFailureKeys: Readonly<Record<AccountCreationFailure, PlainMessageKey>> = {
  usernameTaken: 'registrationSettings.usernameTaken',
  invalidInput: 'registrationSettings.invalidAccountInput',
  failed: 'registrationSettings.createFailed',
};

const inviteFailureKeys: Readonly<Record<InviteFailure, PlainMessageKey>> = {
  used: 'registrationSettings.inviteUsed',
  notFound: 'registrationSettings.inviteNotFound',
  forbidden: 'registrationSettings.inviteForbidden',
  failed: 'registrationSettings.inviteFailed',
};

const valueOf = (event: Event): string => (event.target as HTMLInputElement).value;

type ModeProps = Readonly<{
  t: Translator;
  mode: RegistrationMode;
  loadFailed: boolean;
  isSaving: boolean;
  savedMessage: string | undefined;
  errorText: string | undefined;
  isChanged: boolean;
  onChange: (mode: RegistrationMode) => void;
  onSave: () => void;
}>;

type ModeSectionProps = Readonly<{ onModeSettled: (mode: RegistrationMode) => void }>;

export const RegistrationModeSettingsView = (
  { t, mode, loadFailed, isSaving, savedMessage, errorText, isChanged, onChange, onSave }: ModeProps,
) => (
  <SettingsSection id='registration' title={t('registrationSettings.title')}>
    <div class={rowListClass}>
      <SettingRow
        label={t('registrationSettings.modeLabel')}
        hint={mode === 'admin_created' && t('registrationSettings.modeAdminCreatedDescription')}
      >
        <SegmentedRadio
          name='registrationMode'
          label={t('registrationSettings.modeLabel')}
          value={mode}
          options={registrationModes.map((option) => ({ value: option.value, label: t(option.label) }))}
          onChange={onChange}
        />
      </SettingRow>
    </div>
    {loadFailed && <Notice tone='error'>{t('common.settingsLoadFailed')}</Notice>}
    {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
    {savedMessage !== undefined && <Notice tone='success'>{savedMessage}</Notice>}
    {isChanged && (
      <div class={sectionActionClass}>
        <button type='button' disabled={isSaving} onClick={onSave} class={primaryButtonClass}>
          {isSaving ? t('common.saving') : t('common.save')}
        </button>
      </div>
    )}
  </SettingsSection>
);

export const RegistrationModeSettingsSection = ({ onModeSettled }: ModeSectionProps) => {
  const t = readTranslator(document);
  const [mode, setMode] = useState<RegistrationMode>('invite');
  const [savedMode, setSavedMode] = useState<RegistrationMode>('invite');
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchRegistrationMode().then((loaded) => {
      setMode(loaded);
      setSavedMode(loaded);
      onModeSettled(loaded);
    }, () => setLoadFailed(true));
  }, []);

  const handleChange = (next: RegistrationMode) => {
    setMode(next);
    setSavedMessage(undefined);
    setErrorText(undefined);
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSavedMessage(undefined);
    setErrorText(undefined);
    try {
      const saved = await saveRegistrationMode(mode);
      setMode(saved);
      setSavedMode(saved);
      setLoadFailed(false);
      onModeSettled(saved);
      setSavedMessage(t('common.saved'));
    } catch {
      setErrorText(t('registrationSettings.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <RegistrationModeSettingsView
      t={t}
      mode={mode}
      loadFailed={loadFailed}
      isSaving={isSaving}
      savedMessage={savedMessage}
      errorText={errorText}
      isChanged={loadFailed || hasChanges(savedMode, mode)}
      onChange={handleChange}
      onSave={handleSave}
    />
  );
};

type CreateAccountProps = Readonly<{
  t: Translator;
  username: string;
  password: string;
  isCreating: boolean;
  createdMessage: string | undefined;
  errorText: string | undefined;
  onUsernameInput: (value: string) => void;
  onPasswordInput: (value: string) => void;
  onSubmit: (e: Event) => void;
  isOpen: boolean;
  onToggle: (open: boolean) => void;
}>;

export const CreateAccountSettingsView = (
  {
    t,
    username,
    password,
    isCreating,
    createdMessage,
    errorText,
    onUsernameInput,
    onPasswordInput,
    onSubmit,
    isOpen,
    onToggle,
  }: CreateAccountProps,
) => (
  <SettingsSection id='create-account' title={t('registrationSettings.createAccountTitle')}>
    <div class='space-y-3'>
      {createdMessage !== undefined && <Notice tone='success'>{createdMessage}</Notice>}
      {isOpen
        ? (
          <form onSubmit={onSubmit}>
            <div class={rowListClass}>
              <SettingRow label={t('registrationSettings.username')} htmlFor='settings-create-username' wide>
                <input
                  id='settings-create-username'
                  type='text'
                  autocomplete='off'
                  value={username}
                  onInput={(e: Event) => onUsernameInput(valueOf(e))}
                  required
                  class={inputClass}
                />
              </SettingRow>
              <SettingRow label={t('registrationSettings.password')} htmlFor='settings-create-password' wide>
                <input
                  id='settings-create-password'
                  type='password'
                  autocomplete='new-password'
                  value={password}
                  onInput={(e: Event) => onPasswordInput(valueOf(e))}
                  required
                  class={inputClass}
                />
              </SettingRow>
            </div>
            {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
            <div class={sectionActionClass}>
              <button type='button' class={textButtonClass} onClick={() => onToggle(false)}>キャンセル</button>
              <button type='submit' disabled={isCreating} class={primaryButtonClass}>
                {isCreating ? t('registrationSettings.creating') : t('registrationSettings.create')}
              </button>
            </div>
          </form>
        )
        : (
          <button type='button' class={secondaryButtonClass} onClick={() => onToggle(true)}>
            {t('registrationSettings.openCreateForm')}
          </button>
        )}
    </div>
  </SettingsSection>
);

export const CreateAccountSettingsSection = () => {
  const t = readTranslator(document);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [createdMessage, setCreatedMessage] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isCreating) return;
    setIsCreating(true);
    setCreatedMessage(undefined);
    setErrorText(undefined);
    try {
      const created = await createAccountByAdmin({ username, password });
      setCreatedMessage(t('registrationSettings.created', { username: created.username }));
      setUsername('');
      setPassword('');
      setIsOpen(false);
    } catch (error) {
      setErrorText(t(accountCreationFailureKeys[classifyAccountCreationFailure(error)]));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <CreateAccountSettingsView
      t={t}
      username={username}
      password={password}
      isCreating={isCreating}
      createdMessage={createdMessage}
      errorText={errorText}
      onUsernameInput={setUsername}
      onPasswordInput={setPassword}
      onSubmit={handleSubmit}
      isOpen={isOpen}
      onToggle={setIsOpen}
    />
  );
};

type InvitesProps = Readonly<{
  t: Translator;
  registrationMode: RegistrationMode | undefined;
  invites: readonly RegistrationInvite[];
  loadFailed: boolean;
  isIssuing: boolean;
  issuedUrl: string | undefined;
  copyMessage: string | undefined;
  errorText: string | undefined;
  revokingId: string | undefined;
  onIssue: () => void;
  onCopy: () => void;
  onRevoke: (id: string) => void;
}>;

export const InvitesSettingsView = (
  {
    t,
    registrationMode,
    invites,
    loadFailed,
    isIssuing,
    issuedUrl,
    copyMessage,
    errorText,
    revokingId,
    onIssue,
    onCopy,
    onRevoke,
  }: InvitesProps,
) => (
  <SettingsSection id='invites' title={t('registrationSettings.invitesTitle')}>
    <div class='space-y-3'>
      {shouldNoteInviteUnavailable(registrationMode) && (
        <p class='text-sm text-muted'>{t('registrationSettings.invitesUnavailable')}</p>
      )}
      {loadFailed && <Notice tone='error'>{t('registrationSettings.invitesLoadFailed')}</Notice>}
      {invites.length > 0 && (
        <ul class='divide-y divide-line border-b border-line'>
          {invites.map((invite) => (
            <li key={invite.id} class='flex items-center justify-between gap-3 py-3'>
              <span class='min-w-0'>
                <span class='block text-sm text-ink'>
                  {inviteStatusLabel(t, invite.status, invite.usedByUsername)}
                </span>
                <span class={`${hintClass} block`}>
                  {t('registrationSettings.issuedAt', { date: formatInviteDate(invite.createdAt) })}
                </span>
                <span class={`${hintClass} block`}>
                  {t('registrationSettings.expiresAt', { date: formatInviteDate(invite.expiresAt) })}
                </span>
              </span>
              {canRevokeInvite(invite.status) && (
                <button
                  type='button'
                  disabled={revokingId === invite.id}
                  onClick={() => onRevoke(invite.id)}
                  class={dangerTextButtonClass}
                >
                  {t('registrationSettings.revoke')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {issuedUrl !== undefined && (
        <div class='space-y-2'>
          <div class='flex gap-2'>
            <input
              type='text'
              readOnly
              value={issuedUrl}
              aria-label={t('registrationSettings.inviteLinkLabel')}
              class={inputClass}
            />
            <button type='button' onClick={onCopy} class={secondaryButtonClass}>
              {t('registrationSettings.copy')}
            </button>
          </div>
          <p class={hintClass}>{t('registrationSettings.issuedNote')}</p>
          {copyMessage !== undefined && <Notice tone='success'>{copyMessage}</Notice>}
        </div>
      )}
      {errorText !== undefined && <Notice tone='error'>{errorText}</Notice>}
      <button type='button' disabled={isIssuing} onClick={onIssue} class={secondaryButtonClass}>
        {isIssuing ? t('registrationSettings.issuing') : t('registrationSettings.issue')}
      </button>
    </div>
  </SettingsSection>
);

type InvitesSectionProps = Readonly<{ registrationMode: RegistrationMode | undefined }>;

export const InvitesSettingsSection = ({ registrationMode }: InvitesSectionProps) => {
  const t = readTranslator(document);
  const [invites, setInvites] = useState<readonly RegistrationInvite[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issuedUrl, setIssuedUrl] = useState<string | undefined>(undefined);
  const [copyMessage, setCopyMessage] = useState<string | undefined>(undefined);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [revokingId, setRevokingId] = useState<string | undefined>(undefined);

  const reload = async () => {
    try {
      setInvites(await fetchInvites());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const handleIssue = async () => {
    if (isIssuing) return;
    setIsIssuing(true);
    setCopyMessage(undefined);
    setErrorText(undefined);
    try {
      setIssuedUrl((await issueInvite()).url);
      await reload();
    } catch (error) {
      setErrorText(t(inviteFailureKeys[classifyInviteFailure(error)]));
    } finally {
      setIsIssuing(false);
    }
  };

  const handleCopy = async () => {
    if (issuedUrl === undefined) return;
    try {
      await navigator.clipboard.writeText(issuedUrl);
      setCopyMessage(t('registrationSettings.copied'));
    } catch {
      setCopyMessage(t('registrationSettings.copyFailed'));
    }
  };

  const handleRevoke = async (id: string) => {
    if (revokingId !== undefined) return;
    setRevokingId(id);
    setErrorText(undefined);
    try {
      await revokeInvite(id);
    } catch (error) {
      setErrorText(t(inviteFailureKeys[classifyInviteFailure(error)]));
    } finally {
      setRevokingId(undefined);
    }
    await reload();
  };

  return (
    <InvitesSettingsView
      t={t}
      registrationMode={registrationMode}
      invites={invites}
      loadFailed={loadFailed}
      isIssuing={isIssuing}
      issuedUrl={issuedUrl}
      copyMessage={copyMessage}
      errorText={errorText}
      revokingId={revokingId}
      onIssue={handleIssue}
      onCopy={handleCopy}
      onRevoke={handleRevoke}
    />
  );
};

export const RegistrationSettingsSection = () => {
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode | undefined>(undefined);
  return (
    <>
      <RegistrationModeSettingsSection onModeSettled={setRegistrationMode} />
      <InvitesSettingsSection registrationMode={registrationMode} />
      <CreateAccountSettingsSection />
    </>
  );
};
