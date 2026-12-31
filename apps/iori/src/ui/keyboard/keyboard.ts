import { BLOCK_ATTRIBUTE } from './attributes.ts';
import { domListView } from './domListView.ts';
import { Chord, type FocusKind, type KeyPress } from './interpretKey.ts';
import { createListNavigator, type ListNavigator } from './listNavigator.ts';
import type { CommandId } from './shortcuts.ts';

/** 実行できなかったときは false を返し、既定の動作を残す */
export type CommandHandler = () => boolean;
export type CommandHandlers = Readonly<Partial<Record<CommandId, CommandHandler>>>;

export type ShortcutLayer = 'screen' | 'global';

type Registration = Readonly<{ handlers: CommandHandlers; layer: ShortcutLayer }>;

const BLOCKING_SELECTOR = `dialog[open], [role="menu"], [${BLOCK_ATTRIBUTE}]`;
const TEXT_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const CONTROL_SELECTOR =
  'a[href], button, summary, video, audio, [role="button"], [role="link"], [role="tab"], [role="menuitem"]';

const registrations = new Set<Registration>();
let chord = Chord.idle;
let navigator: ListNavigator | undefined;
let uninstall: (() => void) | undefined;

const handlerOf = (command: CommandId): CommandHandler | undefined => {
  const found = [...registrations].filter((registration) => registration.handlers[command] !== undefined);
  return (found.findLast((registration) => registration.layer === 'screen') ?? found.at(-1))?.handlers[command];
};

export const availableCommands = (): ReadonlySet<CommandId> =>
  new Set([...registrations].flatMap((registration) => Object.keys(registration.handlers) as CommandId[]));

export const listNavigator = (): ListNavigator => navigator ??= createListNavigator(domListView);

const focusKindOf = (element: Element | null): FocusKind => {
  if (element?.matches(TEXT_SELECTOR) === true) return 'text';
  return element?.matches(CONTROL_SELECTOR) === true ? 'control' : 'other';
};

const toKeyPress = (event: KeyboardEvent): KeyPress => ({
  key: event.key,
  keyCode: event.keyCode,
  isComposing: event.isComposing,
  hasModifier: event.metaKey || event.ctrlKey || event.altKey,
  repeat: event.repeat,
});

const onKeyDown = (event: KeyboardEvent): void => {
  if (event.defaultPrevented) return;
  const result = Chord.press(chord, toKeyPress(event), {
    focus: focusKindOf(document.activeElement),
    isBlocked: document.querySelector(BLOCKING_SELECTOR) !== null,
    now: event.timeStamp,
    available: availableCommands(),
  });
  chord = result.chord;
  if (result.kind === 'pass') return;
  if (result.kind === 'consume') {
    event.preventDefault();
    return;
  }
  const handled = handlerOf(result.command)?.() === true;
  if (handled || result.isSequence) event.preventDefault();
};

const install = (): () => void => {
  const onPointerDown = () => {
    chord = Chord.idle;
    navigator?.clear();
  };
  const observer = new MutationObserver(() => navigator?.sync());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('pointerdown', onPointerDown, true);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('pointerdown', onPointerDown, true);
    observer.disconnect();
  };
};

export const registerShortcuts = (handlers: CommandHandlers, layer: ShortcutLayer = 'screen'): () => void => {
  if (globalThis.window === undefined) return () => {};
  const registration: Registration = { handlers, layer };
  registrations.add(registration);
  uninstall ??= install();
  return () => {
    registrations.delete(registration);
    if (registrations.size > 0) return;
    uninstall?.();
    uninstall = undefined;
    navigator?.clear();
    chord = Chord.idle;
  };
};
