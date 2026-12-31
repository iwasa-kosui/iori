import { useEffect, useRef, useState } from 'hono/jsx';

import type { ConfirmRequest } from '../askConfirmation.tsx';
import { checkRowClass, primaryButtonClass, secondaryButtonClass } from '../styles.ts';
import { showToast } from '../toast.ts';
import { rowPaddingClass } from './SettingRow.tsx';
import { useUnsavedWarning } from './useUnsavedWarning.ts';

const LEAVE_CODES: ConfirmRequest = {
  title: '復旧コードの画面を離れますか？',
  description: '離れると、この復旧コードは再表示できません',
  confirmLabel: '離れる',
  tone: 'danger',
};

type Props = Readonly<{ codes: readonly string[]; onClose: () => void }>;

export const RecoveryCodesPanel = ({ codes, onClose }: Props) => {
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useUnsavedWarning(true, { question: LEAVE_CODES });

  useEffect(() => heading.current?.focus(), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      showToast('復旧コードをコピーしました');
    } catch {
      showToast('コピーできませんでした', 'error');
    }
  };

  return (
    <div class={`space-y-3 py-3 ${rowPaddingClass}`}>
      <h3 ref={heading} tabIndex={-1} class='font-semibold focus-visible:outline-none'>復旧コード</h3>
      <p class='text-sm text-muted'>
        パスキーが使えないときのログインに使います。各コードは1回だけ使えます。この画面を閉じると再表示できません。
      </p>
      <ul class='grid gap-x-4 gap-y-1 rounded-xl bg-field px-4 py-3 font-mono text-base sm:grid-cols-2'>
        {codes.map((code) => <li key={code}>{code}</li>)}
      </ul>
      <button type='button' class={secondaryButtonClass} onClick={copy}>コピー</button>
      <label class={checkRowClass}>
        <input
          type='checkbox'
          class='h-4 w-4 accent-accent'
          checked={saved}
          onChange={(event: Event) => setSaved((event.target as HTMLInputElement).checked)}
        />
        復旧コードを保存しました
      </label>
      <div class='flex justify-end'>
        <button type='button' class={primaryButtonClass} disabled={!saved} onClick={onClose}>閉じる</button>
      </div>
    </div>
  );
};
