import { ImageField } from './ImageField.tsx';
import { SettingRow } from './settings/SettingRow.tsx';
import { inputClass } from './styles.ts';

type Props = Readonly<{
  idPrefix: string;
  displayName: string;
  note: string;
  avatarUrl?: string | undefined;
  /** いま設定しているバナー。未設定なら undefined */
  headerUrl?: string | undefined;
}>;

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';

export const ProfileFormFields = ({ idPrefix, displayName, note, avatarUrl, headerUrl }: Props) => (
  <>
    <SettingRow label='表示名' htmlFor={`${idPrefix}-display-name`} wide>
      <input
        id={`${idPrefix}-display-name`}
        type='text'
        name='display_name'
        value={displayName}
        class={inputClass}
      />
    </SettingRow>
    <SettingRow label='自己紹介' htmlFor={`${idPrefix}-note`} stacked>
      <textarea id={`${idPrefix}-note`} name='note' value={note} rows={3} class={inputClass} />
    </SettingRow>
    <SettingRow label='プロフィール画像'>
      <ImageField
        id={`${idPrefix}-avatar`}
        name='avatar'
        label='プロフィール画像'
        accept={ACCEPT}
        shape='avatar'
        currentUrl={avatarUrl}
        currentAlt='現在のプロフィール画像'
      />
    </SettingRow>
    <SettingRow label='バナー'>
      <ImageField
        id={`${idPrefix}-header`}
        name='header'
        label='バナー'
        accept={ACCEPT}
        shape='banner'
        currentUrl={headerUrl}
        currentAlt='現在のバナー'
      />
    </SettingRow>
    {headerUrl !== undefined && (
      <SettingRow label='バナーを削除' htmlFor={`${idPrefix}-remove-header`}>
        <input id={`${idPrefix}-remove-header`} type='checkbox' name='remove_header' />
      </SettingRow>
    )}
  </>
);
