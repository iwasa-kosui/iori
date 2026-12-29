import { primaryButtonClass, secondaryButtonClass } from './styles.ts';

type Props = Readonly<{
  onReset: () => void;
  /** 省くと、保存のボタンは囲んでいるフォームを送信する */
  onSave?: () => void;
  isSaving?: boolean;
  disabled?: boolean;
}>;

/** 未保存の変更があるときだけ描画する */
export const SaveBar = ({ onReset, onSave, isSaving = false, disabled = false }: Props) => (
  <div class='save-bar glass'>
    <span>変更があります</span>
    <button type='button' class={secondaryButtonClass} disabled={isSaving} onClick={onReset}>元に戻す</button>
    <button
      type={onSave === undefined ? 'submit' : 'button'}
      class={primaryButtonClass}
      disabled={isSaving || disabled}
      onClick={onSave}
    >
      保存
    </button>
  </div>
);
