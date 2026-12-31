import { type CommandId, REPEATABLE_COMMANDS, SHORTCUTS } from './shortcuts.ts';

const CHORD_TIMEOUT_MS = 1000;

export type KeyPress = Readonly<{
  key: string;
  keyCode: number;
  isComposing: boolean;
  /** Cmd、Ctrl、Alt。Shift は文字に含まれるので数えない */
  hasModifier: boolean;
  repeat: boolean;
}>;

export type FocusKind = 'text' | 'control' | 'other';

export type KeyContext = Readonly<{
  focus: FocusKind;
  isBlocked: boolean;
  now: number;
  available: ReadonlySet<CommandId>;
}>;

export type Chord =
  | Readonly<{ kind: 'idle' }>
  | Readonly<{ kind: 'waiting'; first: string; since: number }>;

export type KeyResult =
  | Readonly<{ kind: 'pass'; chord: Chord }>
  | Readonly<{ kind: 'consume'; chord: Chord }>
  | Readonly<{ kind: 'run'; chord: Chord; command: CommandId; isSequence: boolean }>;

const idle = { kind: 'idle' } as Chord;

const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

const availableShortcuts = (available: ReadonlySet<CommandId>) =>
  SHORTCUTS.filter((shortcut) => available.has(shortcut.command));

const pressAfter = (
  chord: Extract<Chord, { kind: 'waiting' }>,
  press: KeyPress,
  available: ReadonlySet<CommandId>,
): KeyResult => {
  if (press.repeat) return { kind: 'consume', chord };
  if (press.key.length > 1 && press.key !== 'Escape' && press.key !== 'Enter') return { kind: 'pass', chord: idle };
  const found = availableShortcuts(available).find((shortcut) =>
    shortcut.strokes.some(([first, second]) => first === chord.first && second === press.key)
  );
  return found === undefined
    ? { kind: 'consume', chord: idle }
    : { kind: 'run', chord: idle, command: found.command, isSequence: true };
};

const pressFirst = (press: KeyPress, context: KeyContext): KeyResult => {
  const shortcuts = availableShortcuts(context.available);
  const startsSequence = shortcuts.some((shortcut) =>
    shortcut.strokes.some((stroke) => stroke.length === 2 && stroke[0] === press.key)
  );
  if (startsSequence) {
    return press.repeat
      ? { kind: 'consume', chord: idle }
      : { kind: 'consume', chord: { kind: 'waiting', first: press.key, since: context.now } };
  }
  const found = shortcuts.find((shortcut) =>
    shortcut.strokes.some((stroke) => stroke.length === 1 && stroke[0] === press.key)
  );
  if (found === undefined) return { kind: 'pass', chord: idle };
  return press.repeat && !REPEATABLE_COMMANDS.has(found.command)
    ? { kind: 'consume', chord: idle }
    : { kind: 'run', chord: idle, command: found.command, isSequence: false };
};

export const Chord = {
  idle,
  press: (chord: Chord, press: KeyPress, context: KeyContext): KeyResult => {
    // 変換中の keydown は、ブラウザーによって keyCode 229 でしか分からない
    if (press.hasModifier || press.isComposing || press.keyCode === 229) return { kind: 'pass', chord: idle };
    if (context.focus === 'text' || context.isBlocked) return { kind: 'pass', chord: idle };
    if (MODIFIER_KEYS.has(press.key)) return { kind: 'pass', chord };
    if (chord.kind === 'waiting' && context.now - chord.since <= CHORD_TIMEOUT_MS) {
      return pressAfter(chord, press, context.available);
    }
    if (press.key === 'Enter' && context.focus === 'control') return { kind: 'pass', chord: idle };
    return pressFirst(press, context);
  },
} as const;
