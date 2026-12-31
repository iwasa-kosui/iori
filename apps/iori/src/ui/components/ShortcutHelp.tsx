import { ACTION_ATTRIBUTE, ITEM_ATTRIBUTE } from '../keyboard/attributes.ts';
import { type CommandId, keyCaps, type Shortcut, SHORTCUT_GROUPS, SHORTCUTS } from '../keyboard/shortcuts.ts';
import { CloseButton } from './CloseButton.tsx';
import { Dialog } from './Dialog.tsx';

/** 投稿の操作は、画面の項目にそのボタンがあるものだけを出す */
export const shownShortcuts = (
  available: ReadonlySet<CommandId>,
  hasAction: (command: CommandId) => boolean,
): readonly Shortcut[] =>
  SHORTCUTS.filter((shortcut) =>
    available.has(shortcut.command) && (shortcut.group !== 'post' || hasAction(shortcut.command))
  );

export const hasActionOnScreen = (command: CommandId): boolean =>
  document.querySelector(`[${ITEM_ATTRIBUTE}] [${ACTION_ATTRIBUTE}="${command}"]`) !== null;

const kbdClass =
  'inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-field px-1.5 font-sans text-xs font-semibold text-ink';

const Keys = ({ shortcut }: Readonly<{ shortcut: Shortcut }>) => (
  <dd class='flex flex-shrink-0 items-center gap-2'>
    {shortcut.strokes.map((stroke) => (
      <span key={stroke.join(' ')} class='flex items-center gap-1'>
        {stroke.flatMap(keyCaps).map((cap, index) => <kbd key={index} class={kbdClass}>{cap}</kbd>)}
      </span>
    ))}
  </dd>
);

export const ShortcutHelp = (
  { shortcuts, onClose }: Readonly<{ shortcuts: readonly Shortcut[]; onClose: () => void }>,
) => (
  <Dialog
    labelledBy='shortcut-help-title'
    onClose={onClose}
    class='w-[calc(100%-32px)] max-w-[640px] overflow-hidden rounded-dialog p-5'
  >
    <div class='mb-3 flex items-center justify-between gap-2'>
      <h2 id='shortcut-help-title' class='text-lg font-bold text-ink'>キーボードショートカット</h2>
      <CloseButton onClick={onClose} />
    </div>
    {/* 全体をスクロールさせると、狭い画面で枠全体にフォーカスが当たる */}
    <div class='grid min-h-0 grid-cols-1 gap-x-8 gap-y-4 overflow-y-auto sm:grid-cols-2'>
      {SHORTCUT_GROUPS.map(({ group, label }) => {
        const rows = shortcuts.filter((shortcut) => shortcut.group === group);
        if (rows.length === 0) return null;
        return (
          <section key={group}>
            <h3 class='mb-1 text-sm font-bold text-muted'>{label}</h3>
            <dl>
              {rows.map((shortcut) => (
                <div key={shortcut.command} class='flex min-h-8 items-center justify-between gap-3'>
                  <dt class='min-w-0 text-sm text-ink'>{shortcut.description}</dt>
                  <Keys shortcut={shortcut} />
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  </Dialog>
);
