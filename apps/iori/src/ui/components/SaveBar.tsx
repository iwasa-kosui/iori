import { useEffect, useRef } from 'hono/jsx';

import { primaryButtonClass, secondaryButtonClass } from './styles.ts';

type Props = Readonly<{
  onReset: () => void;
  /** 省くと、保存のボタンは囲んでいるフォームを送信する */
  onSave?: () => void;
  isSaving?: boolean;
  disabled?: boolean;
}>;

/** 未保存の変更があるときだけ描画する */
export const SaveBar = ({ onReset, onSave, isSaving = false, disabled = false }: Props) => {
  const ref = useRef<HTMLDivElement>(null);
  const wasSaving = useRef(false);

  // 保存に失敗すると帯が残るので、理由を帯に隠れない位置へ出す
  useEffect(() => {
    if (wasSaving.current && !isSaving) {
      const alerts = ref.current?.closest('form')?.querySelectorAll('[role="alert"]');
      alerts?.[alerts.length - 1]?.scrollIntoView({ block: 'nearest' });
    }
    wasSaving.current = isSaving;
  }, [isSaving]);

  return (
    <div ref={ref} class='save-bar glass'>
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
};
