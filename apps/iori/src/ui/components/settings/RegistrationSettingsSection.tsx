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
import { dangerButtonClass, hintClass, inputClass, primaryButtonClass, secondaryButtonClass } from '../styles.ts';
import { TabList, TabPanel, useTabParam } from '../Tabs.tsx';
import { showToast } from '../toast.ts';
import { type AccountCreationFailure, classifyAccountCreationFailure } from './accountCreationFailure.ts';
import { needsRegistrationConfirmation, type RegistrationTabId, registrationTabIds } from './catalog.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { focusTitleIfLost, rememberFocus } from './focus.ts';
import {
  canRevokeInvite,
  classifyInviteFailure,
  formatInviteDate,
  type InviteFailure,
  inviteStatusLabel,
} from './registrationInvites.ts';
import { radioRowClass, rowPaddingClass, sectionActionClass, SettingRow } from './SettingRow.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import { useAutoSave } from './useAutoSave.ts';

const registrationModes: readonly Readonly<
  { value: RegistrationMode; label: PlainMessageKey; description: PlainMessageKey }
>[] = [
  {
    value: 'invite',
    label: 'registrationSettings.modeInvite',
    description: 'registrationSettings.modeInviteDescription',
  },
  {
    value: 'admin_created',
    label: 'registrationSettings.modeAdminCreated',
    description: 'registrationSettings.modeAdminCreatedDescription',
  },
  { value: 'open', label: 'registrationSettings.modeOpen', description: 'registrationSettings.modeOpenDescription' },
];

const TAB_LABELS: Readonly<Record<RegistrationTabId, PlainMessageKey>> = {
  mode: 'registrationSettings.modeLabel',
  invites: 'registrationSettings.invitesTab',
  accounts: 'registrationSettings.createAccountTitle',
};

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
  mode: RegistrationMode | undefined;
  loadFailed: boolean;
  errorText: string | undefined;
  onChange: (mode: RegistrationMode) => void;
}>;

export const RegistrationModeSettingsView = ({ t, mode, loadFailed, errorText, onChange }: ModeProps) => {
  const [isConfirming, setIsConfirming] = useState(false);
  return (
    <div role='radiogroup' aria-label={t('registrationSettings.modeLabel')}>
      {registrationModes.map((option) => (
        <label key={option.value} class={radioRowClass}>
          <input
            type='radio'
            name='registrationMode'
            value={option.value}
            class='h-5 w-5'
            checked={mode === option.value}
            disabled={mode === undefined && !loadFailed}
            onClick={(event: Event) => {
              if (!needsRegistrationConfirmation(option.value)) return;
              // 確認するまでは選んだ状態にしない
              event.preventDefault();
              setIsConfirming(true);
            }}
            onChange={() => onChange(option.value)}
          />
          <span>{t(option.label)}</span>
          <span class={`col-start-2 ${hintClass}`}>{t(option.description)}</span>
        </label>
      ))}
      {loadFailed && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{t('common.settingsLoadFailed')}</Notice>}
      {errorText !== undefined && <Notice tone='error' class={`pb-2 ${rowPaddingClass}`}>{errorText}</Notice>}
      {isConfirming && (
        <ConfirmDialog
          title={t('registrationSettings.confirmOpenTitle')}
          confirmLabel={t('registrationSettings.confirmOpen')}
          onConfirm={() => {
            setIsConfirming(false);
            onChange('open');
          }}
          onCancel={() => setIsConfirming(false)}
        >
          {t('registrationSettings.modeOpenDescription')}
        </ConfirmDialog>
      )}
    </div>
  );
};

const CreateAccountSettings = () => {
  const t = readTranslator(document);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [errorText, setErrorText] = useState<string | undefined>(undefined);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (isCreating) return;
    const restoreFocus = rememberFocus();
    setIsCreating(true);
    setErrorText(undefined);
    try {
      const created = await createAccountByAdmin({ username, password });
      showToast(t('registrationSettings.created', { username: created.username }));
      setUsername('');
      setPassword('');
    } catch (error) {
      setErrorText(t(accountCreationFailureKeys[classifyAccountCreationFailure(error)]));
    } finally {
      setIsCreating(false);
      restoreFocus();
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <SettingRow label={t('registrationSettings.username')} htmlFor='settings-create-username' wide>
        <input
          id='settings-create-username'
          type='text'
          autocomplete='off'
          value={username}
          onInput={(e: Event) => setUsername(valueOf(e))}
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
          onInput={(e: Event) => setPassword(valueOf(e))}
          required
          class={inputClass}
        />
      </SettingRow>
      {errorText !== undefined && <Notice tone='error' class={rowPaddingClass}>{errorText}</Notice>}
      <div class={sectionActionClass}>
        <button type='submit' disabled={isCreating} class={primaryButtonClass}>
          {isCreating ? t('registrationSettings.creating') : t('registrationSettings.create')}
        </button>
      </div>
    </form>
  );
};

const InvitesSettings = () => {
  const t = readTranslator(document);
  const [invites, setInvites] = useState<readonly RegistrationInvite[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issuedUrl, setIssuedUrl] = useState<string | undefined>(undefined);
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
    const restoreFocus = rememberFocus();
    setIsIssuing(true);
    setErrorText(undefined);
    try {
      setIssuedUrl((await issueInvite()).url);
      await reload();
    } catch (error) {
      setErrorText(t(inviteFailureKeys[classifyInviteFailure(error)]));
    } finally {
      setIsIssuing(false);
      restoreFocus();
    }
  };

  const handleCopy = async () => {
    if (issuedUrl === undefined) return;
    try {
      await navigator.clipboard.writeText(issuedUrl);
      showToast(t('registrationSettings.copied'));
    } catch {
      showToast(t('registrationSettings.copyFailed'), 'error');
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
    focusTitleIfLost();
  };

  return (
    <div>
      <SettingRow label={t('registrationSettings.inviteLinkLabel')} hint={t('registrationSettings.issueHint')}>
        <button type='button' disabled={isIssuing} onClick={handleIssue} class={secondaryButtonClass}>
          {isIssuing ? t('registrationSettings.issuing') : t('registrationSettings.issue')}
        </button>
      </SettingRow>
      {issuedUrl !== undefined && (
        <div class={`space-y-1 py-2 ${rowPaddingClass}`}>
          <div class='flex gap-2'>
            <input
              type='text'
              readOnly
              value={issuedUrl}
              aria-label={t('registrationSettings.inviteLinkLabel')}
              class={inputClass}
            />
            <button type='button' onClick={handleCopy} class={secondaryButtonClass}>
              {t('registrationSettings.copy')}
            </button>
          </div>
          <p class={hintClass}>{t('registrationSettings.issuedNote')}</p>
        </div>
      )}
      {errorText !== undefined && <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{errorText}</Notice>}
      {loadFailed && (
        <Notice tone='error' class={`py-2 ${rowPaddingClass}`}>{t('registrationSettings.invitesLoadFailed')}</Notice>
      )}
      {invites.length > 0 && (
        <ul>
          {invites.map((invite) => (
            <li key={invite.id}>
              <SettingRow
                label={inviteStatusLabel(t, invite.status, invite.usedByUsername)}
                hint={
                  <>
                    <span class='block'>
                      {t('registrationSettings.issuedAt', { date: formatInviteDate(invite.createdAt) })}
                    </span>
                    <span class='block'>
                      {t('registrationSettings.expiresAt', { date: formatInviteDate(invite.expiresAt) })}
                    </span>
                  </>
                }
              >
                {canRevokeInvite(invite.status) && (
                  <button
                    type='button'
                    disabled={revokingId === invite.id}
                    onClick={() => handleRevoke(invite.id)}
                    class={dangerButtonClass}
                  >
                    {t('registrationSettings.revoke')}
                  </button>
                )}
              </SettingRow>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const RegistrationSettingsSection = () => {
  const t = readTranslator(document);
  const autoSave = useAutoSave<RegistrationMode | undefined>(
    undefined,
    (mode) => saveRegistrationMode(mode!),
    () => t('registrationSettings.saveFailed'),
  );
  const [loadFailed, setLoadFailed] = useState(false);
  // 招待のタブは、保存できた登録方式に合わせて出し入れする
  const ids = registrationTabIds(autoSave.saved);
  const [tab, setTab] = useTabParam(ids);

  useEffect(() => {
    fetchRegistrationMode().then(autoSave.load, () => setLoadFailed(true));
  }, []);

  return (
    <SettingsSection id='users'>
      <TabList
        idPrefix='users'
        label='ユーザー'
        tabs={ids.map((id) => ({ id, label: t(TAB_LABELS[id]) }))}
        selected={tab}
        onSelect={setTab}
        inCard
        hasPanels
        class='mx-3 my-1.5'
      />
      <TabPanel idPrefix='users' id='mode' selected={tab}>
        <RegistrationModeSettingsView
          t={t}
          mode={autoSave.value}
          loadFailed={loadFailed && autoSave.saved === undefined}
          errorText={autoSave.notice?.kind === 'error' ? autoSave.notice.message : undefined}
          onChange={autoSave.change}
        />
      </TabPanel>
      {ids.includes('invites') && (
        <TabPanel key='invites' idPrefix='users' id='invites' selected={tab}>
          <InvitesSettings />
        </TabPanel>
      )}
      <TabPanel key='accounts' idPrefix='users' id='accounts' selected={tab}>
        <CreateAccountSettings />
      </TabPanel>
    </SettingsSection>
  );
};
